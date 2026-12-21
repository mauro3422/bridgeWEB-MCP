"""Structured local CLI. Read one UTF-8 JSON object on stdin. No shell."""
import argparse, json, re, sys, time, subprocess, sqlite3
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import dot_avisos as d

def check(ok,msg='Parámetros inválidos'):
    if not ok:raise ValueError(msg)
def main(mode,q):
    check(type(q) is dict)
    op=q.pop('accion',None)
    q.pop('traceId',None)
    alias=q.get('alias')
    def fields(*names):
        check(set(q)<=set(names),'Campos no admitidos')
    def slug(k):
        x=q.get(k)
        check(isinstance(x,str) and re.fullmatch('[a-z0-9][a-z0-9_-]{0,79}',x),'Falta o es inválido '+k)
        return x
    def page(items):
        i=q.get('offset',0)
        check(type(i) is int and i>=0)
        out=[]
        for x in items[i:i+20]:
            if out and len(json.dumps(out+[x]))>90000:break
            out.append(x)
        return dict(total=len(items),items=out,siguiente=i+len(out) if i+len(out)<len(items) else None)
    def read(path):
        return json.loads(path.read_text(encoding='utf8')) if path.is_file() else {}
    if mode=='query':
        if op=='estado':
            fields()
            b=read(d.BOX/'destino.json')
            m=read(d.BOX/'actual.json')
            return dict(vinculoVigente=bool(b.get('trace') and b.get('expires',0)>time.time()*1000),
                panelLocal=m.get('panelLocal','sin_dato'),actualizado=m.get('consultado'),pendientes=m.get('pendientes'),errorMonitor=m.get('error'),configurada=bool(d.config().get('sala')))
        if op=='sesiones':
            fields('offset')
            return page([read(p) for p in sorted(d.BOX.glob('presencia-*.json'))])
        if op=='bandeja':
            fields('alias','offset')
            if slug('alias')=='dot':return page(d.inbox(time.time()))
            rows=d.read_rows()
            done={e['ref'] for e in rows if e['tipo']=='acuse'}
            return page([dict(e,id='sala-'+str(e['id'])) for e in reversed(rows) if e['destino']==alias and e['tipo']!='acuse' and e['id'] not in done])
        if op=='historial':
            fields('tarea','offset')
            task=slug('tarea')
            return page([e for e in reversed(d.read_rows()) if e['tarea']==task])
        raise ValueError('Consulta inválida')
    check(mode=='action')
    slug('alias')
    check(alias!='mauro','Usá tu alias de agente')
    if op=='control':
        fields('alias','tarea','sesion')
        check(isinstance(q.get('sesion',''),str) and len(q.get('sesion',''))<=160)
        slug('tarea')
        return d.presence(argparse.Namespace(control=alias,tarea=q['tarea'],sesion=q.get('sesion')),time.time())
    if op=='vincular':
        fields('alias','propia','exclusivaConfirmada')
        check(alias=='dot' and q.get('exclusivaConfirmada') is True and isinstance(q.get('propia'),str) and d.TRACE.fullmatch(q['propia']),'Dot debe confirmar su traza exclusiva')
        old=read(d.BOX/'destino.json')
        check(not old.get('trace') or old['trace']==q['propia'] or old['expires']<=time.time()*1000,'Ya hay otra traza vigente')
        d.save(d.BOX/'destino.json',dict(trace=q['propia'],expires=int((time.time()+28800)*1000)))
        return dict(vinculada=True,horas=8)
    if op=='acuse':
        fields('alias','id')
        i=q.get('id')
        check(isinstance(i,str))
        if re.fullmatch(r'sala-[1-9][0-9]{0,15}',i):
            return d.sala_cli('acuse','--emisor',alias,'--ref',i[5:])
        check(alias=='dot' and re.fullmatch('[0-9a-f]{16}',i))
        return json.loads(subprocess.check_output([sys.executable,'-I','-B',d.__file__,'--acuse',i],timeout=5,stderr=subprocess.DEVNULL))
    check(isinstance(q.get('texto'),str))
    sys.path.insert(0,str(d.room()))
    if op=='mensaje':
        fields('alias','destino','tarea','texto')
        import sala
        return dict(id='sala-'+str(sala.send(alias,slug('destino'),'mensaje',slug('tarea'),q['texto'])))
    if op=='pase':
        fields('alias','agente','ref','etapa','texto')
        agent=slug('agente')
        stage=q.get('etapa')
        check(stage in ('enviado','recibido','inicio','avance','bloqueo','verificado','entregado') and type(q.get('ref')) is int)
        check(alias==('dot' if stage in ('enviado','entregado') else agent),'Alias incompatible con la etapa')
        import pase
        return dict(id=pase.registrar(stage,q['ref'],agent,q['texto']))
    raise ValueError('Acción inválida')

if __name__=='__main__':
    try:
        result=main(sys.argv[1],json.loads(sys.stdin.buffer.read(210001)))
        if result is not None:print(json.dumps(result))
    except ValueError as e:print(json.dumps(dict(error=str(e)[:180])))
    except (OSError,KeyError,sqlite3.Error,subprocess.SubprocessError,ImportError):
        print(json.dumps(dict(error='Revisá configuración, permisos y referencia en Sala.')))
