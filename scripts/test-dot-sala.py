import tempfile,os,sys,json,shutil,time,subprocess
from pathlib import Path
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as folder:
    t=Path(folder)
    os.environ.update(BRIDGE_MCP_METRICS_DIR=folder,BRIDGE_MCP_LOGS_DIR=folder)
    (t/'bridge-events.jsonl').touch()
    (t/'work-receipts').mkdir()
    b=t/'dot-alertas'
    b.mkdir()
    c=t/'coordinacion'
    c.mkdir()
    shutil.copyfile(root.parent/'_reports/Astra-Visor/coordinacion/sala.py',c/'sala.py')
    def cli(*args):
        return json.loads(subprocess.check_output([sys.executable,'-B','-I',str(root/'scripts/dot_avisos.py'),*args]))
    def sala(*args):
        return json.loads(subprocess.check_output([sys.executable,'-B',str(c/'sala.py'),*args]))
    old=cli('--mensaje','QA')['guardado']
    sala('mensaje','--emisor','mauro','--destino','dot','--tarea','qa','--texto','QA')
    (b/'sala.json').write_text(json.dumps(dict(sala=folder,referencias={old:dict(id=1,emisor='mauro',tarea='qa')})))
    assert cli()['pendientes']==1
    assert cli('--acuse',old)['acuse']==2
    assert not sala('bandeja','--destino','dot')
    assert cli('--mensaje','secreto-qa','--tarea','qa')['ref']==3
    assert 'secreto-qa' not in str(cli('--bridge'))
    assert cli()['pendientes']==1
    sala('acuse','--emisor','dot','--ref','3')
    assert cli()['pendientes']==0
    assert cli('--acuse','sala-3')['acuse']==4
    cli('--control','dot','--sesion','prueba')
    assert 'prueba' not in str(cli('--sesiones'))
    path=b/'presencia-dot.json'
    p=json.loads(path.read_text())
    p['time']-=2200
    path.write_text(json.dumps(p))
    assert cli()['avisos'][0]['tipo']=='control_vencido'
    cli('--control','dot')
    sala('encargo','--emisor','dot','--destino','qa','--tarea','qa','--texto','test')
    sys.path.insert(0,str(root/'scripts'))
    import dot_avisos as d
    for n,kind in [(310,'comprobar_continuidad'),(610,'revisar_con_dot'),(1210,'revisar_con_mauro')]:
        assert d.inbox(time.time()+n)[0]['tipo']==kind
    sala('cierre','--emisor','qa','--destino','mauro','--tarea','qa','--texto','fin')
    assert not d.inbox(time.time()+1210)
    m=dict(author=dict(id='movimiento'),task='qa-visor',when=d.datetime.fromtimestamp(time.time()-650).astimezone().isoformat(),state='En marcha',kind='avance',next='probar')
    (t/'feed.js').write_text('window.feed='+json.dumps(dict(messages=[m]))+';')
    assert cli()['avisos'][0]['tipo']=='visor_revisar_dot'
    m['state']='Para revisar'
    (t/'feed.js').write_text('window.feed='+json.dumps(dict(messages=[m]))+';')
    assert cli()['pendientes']==0
    print('OK Visor, Sala, acuses en ambos sentidos, ID anterior, privacidad, control, 5/10/20 y cierre')
