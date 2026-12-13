import { Alerta } from "./ui";

const OK: Record<string, string> = {
  creado: "Registro guardado correctamente.", actualizado: "Cambios guardados correctamente.", eliminado: "Registro eliminado correctamente.",
  archivado: "Registro archivado. Sigue disponible en el historial.", reactivado: "Registro reactivado y disponible de nuevo.",
  creado_otro: "Factura guardada. Puede registrar la siguiente.",
  renovado: "Póliza renovada: se cerró el período anterior y se abrió el siguiente.",
};
const ERR: Record<string, string> = {
  fecha: "No se pudo renovar la póliza: la fecha de vencimiento registrada no es válida.", renovar: "No se pudo renovar la póliza. Intente de nuevo.",
};

/** Mensajes de resultado que llegan en la URL (?ok=creado, ?error=1). */
export function MensajeOk({ ok, error }: { ok?: string; error?: string }) {
  return (
    <>
      {ok && OK[ok] && <Alerta variante="success" mensaje={OK[ok]} />}
      {error && <Alerta variante="danger" titulo="Algo no salió bien" mensaje={ERR[error] ?? "No se pudo completar la acción. Intente de nuevo."} />}
    </>
  );
}
