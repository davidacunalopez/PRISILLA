import Link from "next/link";
import { BotonEnviar, Formulario } from "./formulario";
import { SelectorConNuevo } from "./selector-con-nuevo";
import { AreaTexto, BOTON_SECUNDARIO, Campo, Selector } from "./ui";
import { guardarCamion, guardarChofer, guardarEstacion } from "@/lib/acciones/catalogos";
import type { Camion, Chofer, Estacion } from "@/lib/db/tipos";

const Acciones = ({ volver }: { volver: string }) => (
  <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-5">
    <BotonEnviar className="px-7 py-3">Guardar</BotonEnviar>
    <Link href={volver} className={BOTON_SECUNDARIO + " py-3"}>Cancelar</Link>
  </div>
);
const ESTADOS = ["Activo", "Inactivo"];

export function FormularioCamion({ camion, marcas, choferes }: { camion?: Camion; marcas: string[]; choferes: { id: string; nombre: string }[] }) {
  return (
    <Formulario accion={guardarCamion} className="max-w-3xl rounded-2xl border border-line bg-surface p-5 card-shadow sm:p-6">
      <input type="hidden" name="id" value={camion?.id_camion ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nombre="placa" etiqueta="Placa" valor={camion?.placa} requerido autoCapitalize="characters" autoFocus={!camion} maxLength={20} />
        <SelectorConNuevo nombre="marca" etiqueta="Marca" opciones={marcas} valor={camion?.marca} requerido etiquetaNueva="+ Agregar marca nueva…" placeholder="Nombre de la marca" />
        <Campo nombre="modelo" etiqueta="Modelo" valor={camion?.modelo} />
        <Campo nombre="anio" etiqueta="Año" valor={camion?.anio} tipo="number" inputMode="numeric" min="1900" step="1" />
        <Campo nombre="capacidad" etiqueta="Capacidad" valor={camion?.capacidad} />
        <Selector nombre="estado" etiqueta="Estado" valor={camion?.estado ?? "Activo"} opciones={ESTADOS} requerido />
        <Selector nombre="id_choferpredeterminado" etiqueta="Chofer habitual" valor={camion?.id_choferpredeterminado} vacio="Sin chofer asignado" opciones={choferes.map((c) => ({ valor: c.id, texto: c.nombre }))} ayuda="Se elige solo al registrar viajes y gasolina con este camión." />
        <AreaTexto nombre="notas" etiqueta="Notas" valor={camion?.notas} />
      </div>
      <Acciones volver="/camiones" />
    </Formulario>
  );
}

export function FormularioChofer({ chofer }: { chofer?: Chofer }) {
  return (
    <Formulario accion={guardarChofer} className="max-w-3xl rounded-2xl border border-line bg-surface p-5 card-shadow sm:p-6">
      <input type="hidden" name="id" value={chofer?.id_chofer ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nombre="nombre" etiqueta="Nombre" valor={chofer?.nombre} requerido autoFocus={!chofer} maxLength={100} />
        <Campo nombre="telefono" etiqueta="Teléfono" valor={chofer?.telefono} tipo="tel" inputMode="tel" />
        <Campo nombre="licencia" etiqueta="Licencia" valor={chofer?.licencia} />
        <Selector nombre="estado" etiqueta="Estado" valor={chofer?.estado ?? "Activo"} opciones={ESTADOS} requerido />
      </div>
      <Acciones volver="/choferes" />
    </Formulario>
  );
}

export function FormularioEstacion({ estacion }: { estacion?: Estacion }) {
  return (
    <Formulario accion={guardarEstacion} className="max-w-3xl rounded-2xl border border-line bg-surface p-5 card-shadow sm:p-6">
      <input type="hidden" name="id" value={estacion?.id_empresa ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nombre="nombreempresa" etiqueta="Nombre de la estación" valor={estacion?.nombreempresa} requerido autoFocus={!estacion} maxLength={100} />
        <Selector nombre="estado" etiqueta="Estado" valor={estacion?.estado ?? "Activo"} opciones={ESTADOS} requerido />
        <Campo nombre="contacto" etiqueta="Contacto" valor={estacion?.contacto} />
        <Campo nombre="telefono" etiqueta="Teléfono" valor={estacion?.telefono} tipo="tel" inputMode="tel" />
        <Campo nombre="email" etiqueta="Correo" valor={estacion?.email} tipo="email" inputMode="email" />
        <AreaTexto nombre="notas" etiqueta="Notas" valor={estacion?.notas} />
      </div>
      <Acciones volver="/estaciones" />
    </Formulario>
  );
}
