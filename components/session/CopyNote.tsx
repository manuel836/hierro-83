/** Lo que se ve es una copia: sin señal no se pudo preguntar al servidor. */
export default function CopyNote() {
  return (
    <p role="status" className="rounded-md bg-surface-muted p-3 text-sm text-text">
      Sin señal. Esto es lo último que se guardó en tu teléfono.
    </p>
  );
}
