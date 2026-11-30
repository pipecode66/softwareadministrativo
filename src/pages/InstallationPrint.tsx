import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { Button } from '../components/ui';
import { apiInstallation, INSTALLATION_STATUS_LABELS, installationDurationText, type Installation, type InstallationEvent } from '../data/installations';
import { formatDate } from '../domain/utils';
import './installation-print.css';

type PrintProps = { installation: Installation; events: InstallationEvent[] };
const measurement = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 3 });

function PrintSheet({ installation: item, events }: PrintProps) {
  const reference = events.find(event => event.action === 'create')?.details.referencePhotoId;
  const advances = events.filter(event => event.action === 'progress-photos').reverse();
  const requests = new Map(events.filter(event => event.action === 'request-progress').map(event => [event.id, event.details.note]));
  const photoUrl = (photoId: string) => `/api/v1/installations/${encodeURIComponent(item.id)}/photos/${encodeURIComponent(photoId)}`;
  return <>
    <header><img src="/logo.svg" alt="Intermedios Gestión" width="192" height="48" /><div><h1>Ficha de instalación</h1><p>OT #{String(item.orderNumber).padStart(4, '0')} · {INSTALLATION_STATUS_LABELS[item.status]}</p></div></header>
    <h2>{item.clientName}</h2>
    <p>{item.description}</p>
    <dl>
      <div><dt>Dirección de instalación</dt><dd>{item.address}</dd></div>
      {(item.contactName || item.contactPhone) && <div><dt>Contacto</dt><dd>{[item.contactName, item.contactPhone].filter(Boolean).join(' · ')}</dd></div>}
      <div><dt>Inicio programado</dt><dd>{formatDate(item.scheduledStartAt, true)}</dd></div>
      <div><dt>Fin programado</dt><dd>{formatDate(item.scheduledEndAt, true)}</dd></div>
      <div><dt>Responsable principal</dt><dd>{item.installerName || 'Sin asignar'}</dd></div>
      {item.teamName && <div><dt>Equipo</dt><dd>{item.teamName}</dd></div>}
    </dl>
    {item.instructions && <><h2>Indicaciones para el trabajo</h2><p>{item.instructions}</p></>}
    {item.products.length > 0 && <><h2>Trabajos de la OT</h2><ul>{item.products.map(product => <li key={product.id}>
      <strong>{measurement.format(product.quantity)} × {product.description}</strong>
      {product.materials.map(material => <p key={material.id}>{material.material} · {measurement.format(material.length)} × {measurement.format(material.width)} m</p>)}
    </li>)}</ul></>}
    {typeof reference === 'string' && <><h2>Imagen de referencia</h2><img className="installation-print-photo" src={photoUrl(reference)} alt="Referencia para el montaje" /></>}
    {item.members.length > 0 && <><h2>Registro del equipo</h2><table><thead><tr><th>Instalador</th><th>Llegada</th><th>Salida</th><th>Trabajo efectivo</th></tr></thead><tbody>
      {item.members.map(member => <tr key={member.userId}><td>{member.name}</td><td>{formatDate(member.arrivedAt || undefined, true)}</td><td>{formatDate(member.checkedOutAt || undefined, true)}</td><td>{installationDurationText(member.netWorkMinutes)}</td></tr>)}
    </tbody></table></>}
    {advances.length > 0 && <><h2>Avances fotográficos</h2>{advances.map(event => <section key={event.id}>
      <h3>{formatDate(event.occurredAt, true)} · {event.actor.name}</h3>
      {typeof event.details.progressRequestId === 'string' && requests.get(event.details.progressRequestId) && <p>{requests.get(event.details.progressRequestId)}</p>}
      <div className="installation-print-gallery">{Array.isArray(event.details.photoIds) && event.details.photoIds.filter((id): id is string => typeof id === 'string').map((id, index) => <img key={id} className="installation-print-photo" src={photoUrl(id)} alt={`Foto ${index + 1} del avance`} />)}</div>
    </section>)}</>}
    {item.result && <><h2>Resultado de la instalación</h2><p>{item.result}</p><p>Finalizada el {formatDate(item.completedAt || undefined, true)}</p>
      {item.checklist && <p>Montaje verificado · {item.checklist.electrical === 'VERIFIED' ? 'Conexión eléctrica verificada' : 'Conexión eléctrica no aplicable'}</p>}</>}
    {item.evidence && <><h2>Evidencia de cierre</h2><img className="installation-print-photo" src={item.evidence.url} alt="Fotografía de cierre" /></>}
  </>;
}

export function InstallationPrintButton({ installationId }: { installationId: string }) {
  const [report, setReport] = useState<PrintProps | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const sheet = useRef<HTMLElement>(null);
  async function prepare() {
    setLoading(true); setError('');
    try { setReport(await apiInstallation(installationId)); }
    catch { setError('No se pudo consultar la ficha actualizada. Revisa la conexión y vuelve a imprimir.'); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    if (!report || !sheet.current) return;
    let active = true;
    const close = () => setReport(null);
    window.addEventListener('afterprint', close);
    const images = Array.from(sheet.current.querySelectorAll('img'));
    // Wait for the authorized images before opening the native print/PDF dialog.
    void Promise.all(images.map(image => image.decode())).then(() => {
      if (active) window.print();
    }).catch(() => {
      if (active) { setError('No se pudo preparar la ficha con sus imágenes. Revisa la conexión y vuelve a imprimir.'); close(); }
    });
    return () => { active = false; window.removeEventListener('afterprint', close); };
  }, [report]);
  return <div>
    <Button variant="secondary" disabled={loading || Boolean(report)} onClick={() => void prepare()}><Printer size={16} />{loading || report ? 'Preparando ficha…' : 'Imprimir / Guardar PDF'}</Button>
    {error && <p role="alert" className="form-alert">{error}</p>}
    {report && createPortal(<article ref={sheet} className="installation-print-sheet" aria-label="Ficha de instalación"><PrintSheet {...report} /></article>, document.body)}
  </div>;
}
