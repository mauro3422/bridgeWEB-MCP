"""Avisos locales. No lee comandos, contenido de conversaciones ni salidas de terminal."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import time
from datetime import datetime
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.getenv("BRIDGE_MCP_METRICS_DIR") or ROOT / "data").resolve()
BOX = DATA / "dot-alertas"
TERM = re.compile(r"term_\d{10,16}_\d{1,12}\.json")
TRACE = re.compile(r"mssr-[a-zA-Z0-9_-]{6,100}")


def stamp(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()


def save(path, item):
    path.parent.mkdir(exist_ok=True, parents=True)
    tmp = path.with_suffix("." + uuid4().hex + ".tmp")
    tmp.write_text(json.dumps(item, ensure_ascii=True), encoding="utf8")
    tmp.replace(path)


def recent(now):
    # Lectura acotada y secuencial, sin bloquear la base de métricas.
    rows = []
    log = Path(os.getenv("BRIDGE_MCP_LOGS_DIR") or ROOT / "logs") / "bridge-events.jsonl"
    with log.open("rb") as stream:
        stream.seek(max(0, log.stat().st_size - 4194304))
        if stream.tell():
            stream.readline()
        for line in stream:
            if b'chatgpt-web' not in line:
                continue
            try:
                x = json.loads(line)
            except ValueError:
                continue
            if x.get('type') != 'tool_call' or x.get('caller') != 'chatgpt-web' or not x.get('traceId'):
                continue
            if now-3600 <= x['startedAtMs']/1000 <= now:
                rows.append(tuple(x.get(k) for k in ('traceId','taskKey','startedAtIso','tool','operationSubject','ok')))
    rows.sort(key=lambda r:r[2], reverse=True)
    groups = {}
    for trace, task, at, tool, subject, ok in reversed(rows):
        if not TRACE.fullmatch(trace) or not task or not re.fullmatch(r"[\w.-]{1,96}", task) or task in ('unknown','unscoped'):
            continue
        g = groups.setdefault(trace, dict(task=task, reads=[], jobs=[], report=0, end=0))
        g["last"] = ts = stamp(at)
        if not ok:
            continue
        if tool == "skill_bootstrap" and subject in ("persist", "close"):
            g["publishing"] = True
        if tool in ("terminal_read", "work_peek", "work_finish"):
            g["reads"].append(ts)
        if tool == "mssr_trace_record" and subject in ("persistence","close","completed"):
            g["report"] = ts
        if tool == "work_finish" or (tool == "mssr_trace_record" and subject in ("completed","close","outcome")):
            g["end"] = ts
    folder = DATA / "work-receipts"
    for name in os.listdir(folder):
        if not TERM.fullmatch(name) or int(name.split("_")[1])/1000 < now-3600:
            continue
        path = folder / name
        try:
            r = json.loads(path.read_text(encoding="utf8"))
            if r.get("schema") != "bridge-work-receipt-v1" or r.get("id") != path.stem:
                continue
            g = groups.get(r.get("traceId"))
            if g is None:
                continue
            if r.get("completedAt"):
                at = stamp(r["completedAt"])
                if now-3600 <= at <= now:
                    g["jobs"].append((at, path.stem, r.get("exitCode") != 0 or bool(r.get("signal"))))
            elif stamp(r["startedAt"]) >= now-3600:
                g["running"] = True
        except (OSError, KeyError, ValueError, TypeError):
            continue
    return groups


def evaluate(groups, now):
    alerts = []
    for trace, g in groups.items():
        jobs = sorted(g["jobs"])
        def add(kind, at, ref):
            key = hashlib.sha256(f"{trace}|{kind}|{ref}".encode()).hexdigest()[:16]
            alerts.append(dict(id=key, tipo=kind, tarea=g["task"][:96], traza=trace,
                               minutos=int((now-at)/60), referencia=ref))
        if jobs:
            at, ref, failed = jobs[-1]
            if failed and now-at >= 180 and not any(t >= at for t in g["reads"]) and g["report"] < at and g["end"] < at:
                add("fallo_sin_consulta_observable", at, ref)
            if failed and len(jobs)>1 and jobs[-2][2] and at-jobs[-2][0] <= 3600 and g["report"] < at and g["end"] < at:
                add("dos_ejecuciones_fallidas", at, ref)
            if not failed and now-at >= 300 and g["report"] < at and g["end"] < at and now-g["last"] >= 300 and not g.get("running") and not g.get("publishing"):
                add("ejecucion_exitosa_sin_reporte_observable", at, ref)
        if now-g["last"] >= 900 and not g.get("publishing") and not any(x["traza"] == trace for x in alerts) and not g.get("running") and g["end"] < g["last"] and g["report"] < g["last"]:
            add("traza_sin_actividad_observable", g["last"], str(int(g["last"])))
    return sorted(alerts, key=lambda a: (a["tipo"] == "traza_sin_actividad_observable", a["minutos"]))



# Sala es la autoridad de lectura para mensajes dirigidos a Dot.
import sqlite3, subprocess, sys
from contextlib import closing

def config():
    path=BOX/'sala.json'
    return json.loads(path.read_text(encoding='utf8')) if path.is_file() else {}

def room():
    return Path(config()['sala'])/'coordinacion'

def sala_cli(*args):
    result=subprocess.run([sys.executable,'-B',str(room()/'sala.py'),*args],
        capture_output=True, timeout=5, check=True)
    return json.loads(result.stdout)

def read_rows():
    path=(room()/'sala.sqlite').resolve()
    with closing(sqlite3.connect(path.as_uri()+'?mode=ro',uri=True,timeout=.5)) as db:
        db.row_factory=sqlite3.Row
        return [dict(row) for row in db.execute('SELECT * FROM eventos ORDER BY id')]

def signal(kind,key,at,now,**attrs):
    return dict(id=hashlib.sha256((kind+'|'+key).encode()).hexdigest()[:16],
        tipo=kind,minutos=max(0,int((now-at)/60)),**attrs)

def supervise(rows,now):
    output=[]
    # Una comprobación es explícita. Un acuse no equivale a supervisión.
    anchor=config().get('ultimo_control_declarado')
    if anchor and not (BOX/'presencia-dot.json').exists() and now-stamp(anchor)>=2100:
        output.append(signal('control_dot_sin_confirmar',anchor,stamp(anchor),now,agente='dot',tarea='frecuencia-dot'))
    for path in sorted(BOX.glob('presencia-*.json')):
        p=json.loads(path.read_text(encoding='utf8'))
        age=int((now-p['time'])/60)
        if age>=p['intervalo']+5:
            output.append(signal('control_vencido',p['alias']+str(p['time']),p['time'],now,
                agente=p['alias'],tarea=p['tarea']))
    active={}
    for e in rows:
        if e['tipo']=='encargo':
            active[e['tarea']]=[e['destino'],e]
        if e['tipo']=='cierre': active.pop(e['tarea'],None)
        if e['tarea'] in active and e['tipo'] in ('relevo','avance','checkpoint','correccion'):
            a=active[e['tarea']]
            if e['tipo']=='relevo': a[0]=e['destino']
            a[1]=e
        r=e['recurso'].split('/')
        if e['tipo']!='mensaje' or len(r)<3 or r[0]!='pase':continue
        k=('pase',str(e['id']) if r[1]=='enviado' else r[2])
        if r[1]=='enviado' and e['emisor']=='dot':active[k]=[e['destino'],e]
        elif k in active:
            if r[1]=='entregado' and e['emisor']=='dot': active.pop(k)
            elif e['emisor']==active[k][0]:active[k][1]=e
    for alias,e in active.values():
        at=stamp(e['fecha'])
        age=now-at
        if age<300: continue
        status='bloqueo_declarado' if e['recurso'].startswith('pase/bloqueo/') else (
            'revisar_con_mauro' if age>=1200 else 'revisar_con_dot' if age>=600 else 'comprobar_continuidad')
        output.append(signal(status,str(e['id']),at,now,tarea=e['tarea'],agente=alias,ref=e['id']))
    return output

def feed_checks(rows,now):
    # Último informe de cada alias. No convertir un informe en una orden.
    path=room().parent/'feed.js'
    if not path.is_file(): return []
    if path.stat().st_size>33554432: return [signal('visor_demasiado_grande','feed',now,now)]
    try:
        feed=json.JSONDecoder().raw_decode(path.read_text(encoding='utf-8-sig').split('=',1)[1].strip())[0]
        latest={}
        for m in feed['messages']:
            alias=(m.get('author') or {}).get('id')
            if alias in ('codex-auditoria','dot','mauro') or not alias or not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,79}',alias):continue
            at=stamp(m['when'])
            if alias not in latest or at>=latest[alias][0]:latest[alias]=(at,m)
        checks=[]
        for alias,(at,m) in latest.items():
            k=m['task']
            if not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,79}',k):continue
            if m.get('state')!='En marcha' or m.get('kind')!='avance' or not m.get('next'):continue
            if any(e['tarea']==k and (e['tipo']=='encargo' or e['recurso'].startswith('pase/enviado/') or
                (e['emisor']==alias and e['tipo']!='acuse' and stamp(e['fecha'])>=at)) for e in rows):continue
            age=now-at
            if not 300<=age<86400:continue
            kind='visor_revisar_mauro' if age>=1200 else 'visor_revisar_dot' if age>=600 else 'visor_comprobar_paso'
            checks.append(signal(kind,alias+'|'+k+'|'+m['when'],at,now,tarea=k,agente=alias,texto=str(m['next'])[:600]))
        return checks
    except (AttributeError,ValueError,KeyError,IndexError,TypeError,OSError):
        return [signal('visor_sin_datos','feed',now,now)]


def room_pending(now):
    rows=read_rows()
    requests={e['id']:e for e in rows if e['destino']=='dot' and e['tipo']!='acuse'}
    received={e['ref'] for e in rows if e['tipo']=='acuse' and e['emisor']=='dot'}
    linked={}
    for ident,link in config().get('referencias',{}).items():
        e=requests.get(link['id'])
        if e and e['tarea']==link['tarea'] and e['emisor']==link['emisor']:
            linked[ident]=link['id']
    pending=[dict(id='sala-'+str(i),tipo='mensaje_pendiente',tarea=e['tarea'],ref=i,
        minutos=max(0,int((now-stamp(e['fecha']))/60)),texto=e['texto'])
        for i,e in reversed(list(requests.items())) if i not in received]
    return linked,pending+supervise(rows,now)+feed_checks(rows,now)

def inbox(now):
    result=[]
    linked={}
    if config().get('sala'):
        try: linked,result=room_pending(now)
        except (OSError,ValueError,KeyError,sqlite3.Error):
            result.append(signal('sala_sin_datos','sala',now,now))
    for p in BOX.glob("msg-*.json"):
        if p.stem[4:] in linked:continue
        m=json.loads(p.read_text(encoding='utf8'))
        result.append(dict(id=p.stem[4:],tipo='mensaje_pendiente',minutos=int((now-m['time'])/60),texto=m['text']))
    try: result += evaluate(recent(now),now)
    except OSError: result.append(signal('metricas_sin_datos','logs',now,now))
    return [a for a in result if a['id'].startswith('sala-') or not (BOX/('ack-'+a['id']+'.json')).exists()]

def panel_local(now):
    # Only the configured loopback Sala. Never take a port away from another process.
    import socket,urllib.request
    if config().get('panelLocal') is not True:return 'manual'
    expected=ROOT.parent/'_reports'/'Astra-Visor'/'coordinacion'
    if room().resolve()!=expected.resolve() or not (expected/'sala.py').is_file():return 'ruta_invalida'
    with socket.socket() as sock:
        try:sock.bind(('127.0.0.1',18763))
        except OSError as err:
            return 'puerto_activo' if getattr(err,'winerror',None)==10048 or err.errno==98 else 'sin_respuesta'
        else:
            sock.close()
            last=BOX/'panel-intento.json'
            if last.exists() and now-last.stat().st_mtime<180:return 'esperando'
            save(last,dict(time=now))
            subprocess.Popen([sys.executable,'-B',str(expected/'sala.py'),'servidor'],
                cwd=expected,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
            return 'iniciando'


def snapshot(now):
    data=summary(now)
    try:data['panelLocal']=panel_local(now)
    except (OSError,ValueError):data['panelLocal']='error'
    save(BOX/'actual.json',data)
    print(json.dumps(dict(pendientes=data['pendientes'])))

def presence(a,now):
    slug=r'[a-z0-9][a-z0-9_-]{0,79}'
    if not re.fullmatch(slug,a.control) or not re.fullmatch(slug,a.tarea):
        raise ValueError('Indicá alias y --tarea con ID válido')
    path=BOX/('presencia-'+a.control+'.json')
    prev=json.loads(path.read_text(encoding='utf8')) if path.exists() else {}
    info=dict(alias=a.control,tarea=a.tarea,time=now,intervalo=30 if a.control=='dot' else 15,
              sesion=prev.get('sesion',''))
    if a.sesion:
        info['sesion']=hashlib.sha256(a.sesion.encode()).hexdigest()[:16]
    history=prev.get('anteriores',[])
    if prev.get('time') and now-prev['time']>=60:history=history+[prev['time']]
    info['anteriores']=history[-5:]
    save(path,info)
    print(json.dumps(info))

def summary(now):
    alerts = inbox(now)
    for item in alerts:
        if item['tipo'].startswith('visor_') and item.get('texto'):
            item['siguiente']=item['texto']
    return dict(consultado=datetime.fromtimestamp(now).astimezone().isoformat(timespec="seconds"),
                ventana="60 min, hasta 4 MiB", pendientes=len(alerts),
                avisos=[{k:v for k,v in x.items() if k != "texto"} for x in alerts])


def watch(minutes):
    # Un único escritor. El bloqueo del SO se libera incluso al cerrar la terminal.
    import msvcrt
    BOX.mkdir(exist_ok=True, parents=True)
    with (BOX / "monitor.lock").open("a+b") as lock:
        lock.seek(0)
        msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        end = time.monotonic() + minutes * 60
        last = None
        while time.monotonic() < end:
            now = time.time()
            try:
                result = summary(now)
                ids = [x["id"] for x in result["avisos"]]
            except (OSError, ValueError, KeyError, TypeError) as err:
                result = dict(error=type(err).__name__, consultado=datetime.fromtimestamp(now).astimezone().isoformat())
                ids = ["error"]
            save(BOX / "actual.json", result)
            if ids != last:
                print(json.dumps(result,ensure_ascii=True),flush=True)
                last = ids
            time.sleep(max(0,min(60,end-time.monotonic())))


def main():
    p = argparse.ArgumentParser(description="Avisos de coordinación de Dot. La consulta no confirma lectura.")
    op = p.add_mutually_exclusive_group()
    op.add_argument("--mensaje", help="Guardar mensaje local para Dot (máx. 500 caracteres)")
    op.add_argument("--acuse", help="Confirmar explícitamente un ID pendiente")
    op.add_argument("--vincular", help="Traza explícita del coordinador durante 8 horas")
    op.add_argument("--desvincular", action="store_true")
    op.add_argument("--bridge", action="store_true", help=argparse.SUPPRESS)
    op.add_argument("--vigilar", type=int, metavar="MINUTOS", help="Actualizar actual.json cada minuto durante 1 a 480 minutos")
    op.add_argument('--snapshot',action='store_true',help=argparse.SUPPRESS)
    op.add_argument('--control',help='Confirmar revisión realizada por ALIAS')
    op.add_argument('--sesiones',action='store_true',help='Presencias declaradas y huellas, sin secretos')
    p.add_argument('--sesion',help='Identificador público y estable de sesión, nunca credenciales')
    p.add_argument('--tarea',default='coordinacion')
    p.add_argument('--emisor',default='bridge-cli')
    a = p.parse_args()
    if a.snapshot:return snapshot(time.time())
    if a.control:return presence(a,time.time())
    if a.sesiones:
        print(json.dumps([json.loads(x.read_text(encoding='utf8')) for x in BOX.glob('presencia-*.json')]))
        return
    if a.vigilar is not None:
        if not 1 <= a.vigilar <= 480:
            p.error("El intervalo debe ser de 1 a 480 minutos")
        return watch(a.vigilar)
    now = time.time()
    if a.mensaje is not None:
        if not 0 < len(a.mensaje.strip()) <= 500:
            p.error("Mensaje vacío o demasiado largo")
        if config().get('sala'):
            n=sala_cli('mensaje','--emisor',a.emisor,'--destino','dot','--tarea',a.tarea,'--texto='+a.mensaje)['guardado']
            print(json.dumps(dict(guardado='sala-'+str(n),ref=n)))
            return
        key = uuid4().hex[:16]
        save(BOX / ("msg-"+key+".json"), dict(time=now,text=a.mensaje.strip()))
        print(json.dumps(dict(guardado=key)))
        return
    if a.vincular is not None or a.desvincular:
        if not a.desvincular and not TRACE.fullmatch(a.vincular):
            p.error("Se requiere un ID de traza MSSR válido")
        save(BOX / "destino.json", dict(trace=a.vincular, expires=int((now+28800)*1000)))
        print(json.dumps(dict(vinculada=a.vincular)))
        return
    alerts = inbox(now)
    if a.acuse is not None:
        if config().get('sala'):
            linked,_=room_pending(now)
            ref=linked.get(a.acuse)
            if re.fullmatch(r'sala-[1-9][0-9]*',a.acuse):ref=int(a.acuse[5:])
            if ref:
                n=sala_cli('acuse','--emisor','dot','--ref',str(ref))['guardado']
                print(json.dumps(dict(confirmado='sala-'+str(ref),acuse=n)))
                return
        if not any(x["id"] == a.acuse for x in alerts):
            p.error("ID desconocido o ya resuelto")
        save(BOX / ("ack-"+a.acuse+".json"), dict(time=now))
        print(json.dumps(dict(confirmado=a.acuse)))
        return
    if a.bridge:
        alerts = [{k:v for k,v in x.items() if k != "texto"} for x in alerts]
    print(json.dumps(dict(ventana="60 min, hasta 4 MiB", pendientes=len(alerts), avisos=alerts[:4] if a.bridge else alerts,
                          consulta="sala_consultar accion=bandeja alias=dot" if a.bridge else "dot-avisos.cmd",
                          acuse="sala_registrar accion=acuse alias=dot id=ID" if a.bridge else "dot-avisos.cmd --acuse ID"), ensure_ascii=True))


if __name__ == "__main__":
    main()
