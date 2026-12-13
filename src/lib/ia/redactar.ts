/** Redacción opcional del mensaje con Gemini (se completa en la fase de IA). */
export async function redactarMensajeConIa(mensaje: string): Promise<{ mensaje: string; error?: string }> {
  return { mensaje, error: "La redacción con IA todavía no está disponible." };
}
