import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useContadorNotificaciones } from './useNotificaciones';

const PanelNotificaciones = lazy(() => import('./PanelNotificaciones'));

interface NotificacionesBellProps {
  /** Solo usuarios con sesión ven la campana. */
  autenticado: boolean;
  clavePublicaVapid?: string | undefined;
  /** Clases opcionales del botón contenedor en la TopBar. */
  pillClass?: string | undefined;
  fadeClass?: string | undefined;
  onHaptic: () => void;
}

function etiquetaContador(total: number): string {
  return total > 9 ? '9+' : String(total);
}

/** Campana minimalista de la TopBar: ícono compacto sin borde pesado y panel bajo demanda. */
export default function NotificacionesBell({
  autenticado,
  clavePublicaVapid,
  pillClass = '',
  fadeClass = '',
  onHaptic,
}: NotificacionesBellProps) {
  const [abierto, setAbierto] = useState(false);
  const [montado, setMontado] = useState(false);
  const boton = useRef<HTMLButtonElement | null>(null);
  const { contador, setContador, refrescar } = useContadorNotificaciones(autenticado);

  useEffect(() => setMontado(true), []);

  // Devuelve el foco a la campana al cerrar el panel (accesibilidad de diálogo).
  const estabaAbierto = useRef(false);
  useEffect(() => {
    if (estabaAbierto.current && !abierto) boton.current?.focus();
    estabaAbierto.current = abierto;
  }, [abierto]);

  if (!autenticado) return null;

  const etiqueta =
    contador > 0 ? `Notificaciones, ${contador} sin leer` : 'Notificaciones, sin avisos pendientes';

  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-label={etiqueta}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        onPointerDown={onHaptic}
        onClick={() => setAbierto((previo) => !previo)}
        className={`ios-press-bounce relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-[#1F2937] transition-colors duration-150 hover:bg-[#111827]/6 hover:text-[#111827] ${pillClass} ${fadeClass}`}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-[18px] w-[18px]"
          aria-hidden="true"
        >
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {contador > 0 && (
          <span
            aria-hidden="true"
            className="animate-fade-up absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#111827] px-1 text-[9px] font-bold leading-none tabular-nums text-[#EDEDED] ring-2 ring-[#EDEDED] transition-transform duration-150"
          >
            {etiquetaContador(contador)}
          </span>
        )}
      </button>

      {montado &&
        abierto &&
        createPortal(
          <Suspense fallback={null}>
            <PanelNotificaciones
              contador={contador}
              setContador={setContador}
              refrescarContador={refrescar}
              clavePublicaVapid={clavePublicaVapid}
              onCerrar={() => setAbierto(false)}
            />
          </Suspense>,
          document.body
        )}
    </>
  );
}
