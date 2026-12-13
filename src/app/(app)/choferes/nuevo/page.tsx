import type { Metadata } from "next";
import { FormularioChofer } from "@/components/formularios-catalogo";
import { EncabezadoPagina } from "@/components/ui";

export const metadata: Metadata = { title: "Nuevo chofer" };
export default function PaginaNuevoChofer() { return (<><EncabezadoPagina seccion="Choferes" titulo="Nuevo chofer" /><FormularioChofer /></>); }
