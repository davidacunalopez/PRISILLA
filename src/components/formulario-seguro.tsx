import Link from "next/link";
import { BotonEnviar, Formulario } from "./formulario";
import { AreaTexto, BOTON_SECUNDARIO, Campo, Selector } from "./ui";
import { guardarSeguro } from "@/lib/acciones/catalogos";
import { PERIODICIDADES, TIPOS_SEGURO, type Seguro } from "@/lib/db/tipos";

export function FormularioSeguro({ seguro, camiones, camionInicial }: { seguro?: Seguro; camiones: { id: string; placa: string }[]; camionInicial?: string }) {
  return (
    <Formulario accion={guardarSeguro} className="max-w-3xl rounded-2xl border border-line bg-surface p-5 card-shadow sm:p-6">
      <input type="hidden" name="id" value={seguro?.id_seguro ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Selector nombre="id_camion" etiqueta="Camión" valor={seguro?.id_camion ?? camionInicial} requerido vacio="Seleccione…" opciones={camiones.map((c) => ({ valor: c.id, texto: c.placa }))} />
        <Selector nombre="tiposeguro" etiqueta="Tipo de seguro" valor={seguro?.tiposeguro ?? "Auto"} requerido opciones={[...TIPOS_SEGURO]} />
        <Campo nombre="aseguradora" etiqueta="Aseguradora" valor={seguro?.aseguradora} />
        <Campo nombre="numeropoliza" etiqueta="Número de póliza" valor={seguro?.numeropoliza} />
        <Selector nombre="periodicidad" etiqueta="Periodicidad" valor={seguro?.periodicidad ?? "Mensual"} requerido opciones={[...PERIODICIDADES]} />
        <Campo nombre="montoprima" etiqueta="Monto prima (CRC)" valor={seguro?.montoprima} tipo="number" step="0.01" min="0" inputMode="decimal" />
        <Campo nombre="fechainicio" etiqueta="Vigencia desde" valor={seguro?.fechainicio} tipo="date" requerido />
        <Campo nombre="fechafin" etiqueta="Vigencia hasta" valor={seguro?.fechafin} tipo="date" requerido />
        <Campo nombre="fechaultimopago" etiqueta="Fecha límite de pago" valor={seguro?.fechaultimopago} tipo="date" ayuda="La que indica la aseguradora; es independiente de la vigencia." />
        <Selector nombre="estado" etiqueta="Estado" valor={seguro?.estado ?? "Activo"} requerido opciones={["Activo", "Renovado", "Cancelado"]} />
        <AreaTexto nombre="notas" etiqueta="Notas" valor={seguro?.notas} />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-5"><BotonEnviar className="px-7 py-3">Guardar póliza</BotonEnviar><Link href="/seguros" className={BOTON_SECUNDARIO + " py-3"}>Cancelar</Link></div>
    </Formulario>
  );
}
