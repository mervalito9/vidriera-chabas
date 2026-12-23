/** No cargó: lo dice y da un botón para probar de nuevo (además, se reintenta solo cuando vuelve la señal). */
export function Reintentar({ mensaje, reintentar }: { mensaje: string; reintentar: () => void }) {
  return (
    <div className="reintentar" role="alert">
      <p>{mensaje}</p>
      <button type="button" className="btn btn-main" onClick={reintentar}>Reintentar</button>
    </div>
  );
}
