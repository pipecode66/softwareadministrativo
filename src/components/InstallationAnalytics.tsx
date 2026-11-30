import { useEffect, useId, useState } from 'react';
import { Card, CardHeader, Field } from './ui';
import { apiInstallationAnalytics, installationCut, type Cut, type InstallationPeriodReport, type InstallationPeriodStats } from '../data/installationAnalytics';
import { installationDurationText } from '../data/installations';
import { formatDate, isCalendarDate, today } from '../domain/utils';

const cuts: Record<Cut,string> = {
  day:'Día', fortnight:'Quincena', month:'Mes', quarter:'Trimestre', year:'Año', range:'Rango de fechas'
};
function Indicators({stats}: {stats: InstallationPeriodStats}) {
  const measured = stats.onTime + stats.late;
  const percent = measured ? new Intl.NumberFormat('es-CO', {style:'percent',maximumFractionDigits:1}).format(stats.onTime / measured) : '—';
  return <dl className="installation-cut-values">
    <div><dt>OT con tiempo trabajado</dt><dd>{stats.workedInstallations}</dd></div>
    <div><dt>Tiempo de trabajo efectivo</dt><dd>{installationDurationText(stats.netWorkMinutes)}</dd></div>
    <div><dt>OT con cierre</dt><dd>{stats.closedInstallations}</dd></div>
    <div><dt>Visitas finalizadas</dt><dd>{stats.closedVisits}</dd></div>
    <div><dt>Cierres a tiempo</dt><dd>{stats.onTime} <small>({percent})</small></dd></div>
    <div><dt>Cierres con retraso</dt><dd>{stats.late}</dd></div>
    {stats.averageLateMinutes !== null && <div><dt>Retraso promedio de los cierres tardíos</dt><dd>{installationDurationText(stats.averageLateMinutes)}</dd></div>}
  </dl>;
}

export function InstallationAnalytics({admin, revision}: {admin: boolean; revision: number}) {
  const id = useId();
  const [cut,setCut] = useState<Cut>('month');
  const [anchor,setAnchor] = useState(today);
  const [custom,setCustom] = useState(() => installationCut('month',today()));
  const {from,to} = cut === 'range' ? custom : installationCut(cut,anchor);
  const valid = isCalendarDate(from) && isCalendarDate(to) && from <= to;
  const [report,setReport] = useState<InstallationPeriodReport | null>(null);
  const [error,setError] = useState('');
  useEffect(() => {
    let active = true;
    let pending = false;
    setReport(null); setError('');
    if (!valid) return;
    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        const next = await apiInstallationAnalytics({from,to});
        if (active) { setReport(next); setError(''); }
      } catch (cause) {
        if (active) { setError(cause instanceof Error ? cause.message : 'No pudimos consultar el rendimiento.'); setReport(null); }
      } finally { pending = false; }
    }
    void refresh();
    const timer = window.setInterval(() => { if (navigator.onLine && document.visibilityState==='visible' && from<=today() && today()<=to) void refresh(); },60_000);
    return () => { active = false; window.clearInterval(timer); };
  },[from,to,valid,revision]);
  const visible = valid && report?.from === from && report?.to === to ? report : null;
  return <Card className="installation-cut"><CardHeader title={admin ? 'Rendimiento de instaladores' : 'Mi rendimiento'} />
    <div className="installation-cut-filters">
      <Field label="Corte de productividad" htmlFor={id+'-cut'}><select id={id+'-cut'} className="select" value={cut} onChange={e=>{
        const next = e.target.value as Cut;
        if (next==='range' && valid) setCustom({from,to});
        setCut(next);
      }}>{Object.entries(cuts).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></Field>
      {cut==='range' ? <>
        <Field label="Desde" htmlFor={id+'-from'}><input id={id+'-from'} type="date" className="input" value={from} max={to || undefined} onChange={e=>setCustom({...custom,from:e.target.value})} /></Field>
        <Field label="Hasta" htmlFor={id+'-to'}><input id={id+'-to'} type="date" className="input" value={to} min={from || undefined} onChange={e=>setCustom({...custom,to:e.target.value})} /></Field>
      </> : <Field label="Fecha del corte" htmlFor={id+'-date'}><input id={id+'-date'} type="date" className="input" value={anchor} onChange={e=>setAnchor(e.target.value)} /></Field>}
    </div>
    {!valid ? <p role="alert" className="field-error">Elige fechas válidas en orden cronológico.</p> : error ? <p role="alert" className="form-alert">{error}</p> :
      !visible ? <p role="status">Consultando el corte…</p> : <>
        <h3>{formatDate(from)} – {formatDate(to)}</h3>
        <Indicators stats={visible.totals} />
        <p className="muted">El tiempo suma los minutos trabajados por cada persona dentro del corte, descontando pausas. La puntualidad compara cada cierre con la hora de entrega programada para esa visita.</p>
        {admin && Boolean(visible.installers?.length) && <div className="installation-cut-people"><h4>Por instalador</h4>{visible.installers!.map(user =>
          <details key={user.id}><summary>{user.name}</summary><Indicators stats={user} /></details>)}</div>}
      </>}
  </Card>;
}
