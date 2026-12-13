import type { Metadata } from "next";
import { FormularioEstacion } from "@/components/formularios-catalogo";
import { EncabezadoPagina } from "@/components/ui";

export const metadata: Metadata = { title: "Nueva estación" };
export default function PaginaNuevaEstacion() { return (<><EncabezadoPagina seccion="Estaciones" titulo="Nueva estación" /><FormularioEstacion /></>); }
