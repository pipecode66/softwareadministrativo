import { useState } from 'react';
import { Camera } from 'lucide-react';
import { Button, Field } from '../components/ui';
import type { Installation, InstallationEvent } from '../data/installations';
import { formatDate } from '../domain/utils';

function Photo({ installationId, photoId, label }: { installationId: string; photoId: string; label: string }) {
  const url = `/api/v1/installations/${encodeURIComponent(installationId)}/photos/${encodeURIComponent(photoId)}`;
  const [failed, setFailed] = useState(false);
  return <a className="installation-gallery-photo" href={url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${label.toLowerCase()}`}>
    {failed ? <span>Abrir fotografía</span> : <img src={url} alt={label} loading="lazy" onError={() => setFailed(true)} />}
  </a>;
}

function Respond({ disabled, send }: { disabled:boolean; send:(files:File[])=>Promise<boolean> }) {
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState('');
  return <div className="stack">
    <label className="field"><span>Fotografías del avance (hasta 6)</span><input type="file" className="input" accept="image/*" multiple disabled={disabled} onChange={event => {
      const selection = Array.from(event.target.files || []);
      event.target.value = '';
      if (files.length + selection.length > 6) { setError('Puedes incluir hasta seis fotografías por avance.'); return; }
      setError(''); setFiles(previous => [...previous, ...selection]);
    }} /></label>
    {files.length > 0 && <ul className="installation-selected-files">{files.map((file,index) => <li key={`${index}-${file.name}`}>
      <span>{file.name}</span><Button variant="ghost" disabled={disabled} aria-label={`Quitar ${file.name}`} onClick={() => setFiles(previous => previous.filter((_,i) => i !== index))}>Quitar</Button>
    </li>)}</ul>}
    {error && <p className="form-alert" role="alert">{error}</p>}
    <Button disabled={disabled || !files.length} onClick={async () => { if (await send(files)) setFiles([]); }}>Enviar avance</Button>
  </div>;
}

export function InstallationProgressPhotos({ installation, events, admin, disabled, requestProgress, sendPhotos }: {
  installation:Installation; events:InstallationEvent[]; admin:boolean; disabled:boolean;
  requestProgress:(note:string)=>Promise<boolean>; sendPhotos:(id:string,files:File[])=>Promise<boolean>;
}) {
  const [note, setNote] = useState('');
  const reference = events.find(event => event.action === 'create')?.details.referencePhotoId;
  const requests = events.filter(event => event.action === 'request-progress');
  const responses = new Map(events.filter(event => event.action === 'progress-photos').map(event => [event.details.progressRequestId,event]));
  const open = installation.productionReady && ['ASSIGNED','IN_PROGRESS','PAUSED'].includes(installation.status);
  const canRespond = !admin && open && ['IN_PROGRESS','PAUSED'].includes(installation.personalStatus || '');
  return <>
    {typeof reference === 'string' && <section className="installation-text-block"><h4>Imagen de referencia</h4>
      <Photo installationId={installation.id} photoId={reference} label="Imagen de referencia de la instalación" />
    </section>}
    <section className="installation-text-block installation-progress"><h4><Camera size={18} />Avances</h4>
      {admin && open && <div className="stack">
        <Field label="Qué debe mostrar el avance (opcional)" htmlFor="installation-progress-note">
          <input className="input" id="installation-progress-note" maxLength={1000} value={note} onChange={event => setNote(event.target.value)} disabled={disabled} />
        </Field>
        <Button variant="secondary" disabled={disabled} onClick={async () => { if (await requestProgress(note.trim())) setNote(''); }}>Solicitar avance</Button>
      </div>}
      {!requests.length && <p className="muted">Sin solicitudes de avance.</p>}
      {requests.map(entry => {
        const response = responses.get(entry.id);
        const photos = Array.isArray(response?.details.photoIds) ? response.details.photoIds.filter((value):value is string => typeof value === 'string') : [];
        return <article className="installation-progress-request" key={entry.id}>
          <strong>{response ? 'Avance recibido' : open ? 'Avance solicitado' : 'Solicitud sin respuesta'}</strong>
          <p>Solicitud de {entry.actor.name} · {formatDate(entry.occurredAt,true)}</p>
          {entry.details.note && <p>{entry.details.note}</p>}
          {response && <><p>Enviado por {response.actor.name} · {formatDate(response.occurredAt,true)}</p>
            <div className="installation-photo-grid">{photos.map((photoId,index) => <Photo key={photoId} installationId={installation.id} photoId={photoId} label={`Foto ${index+1} del avance`} />)}</div>
          </>}
          {!response && canRespond && <Respond disabled={disabled} send={files => sendPhotos(entry.id,files)} />}
          {!response && !admin && open && installation.personalStatus === 'ASSIGNED' && <p>Registra tu llegada para enviar las fotografías.</p>}
        </article>;
      })}
    </section>
  </>;
}
