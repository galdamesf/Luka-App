"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { ESTADO_INICIAL, type AccionFormulario, type EstadoFormulario } from "@/dominio/formulario";
import {
  inicioDeSiempre,
  limitesDelInicio,
  periodoDe,
  periodoDeFecha,
  periodoVecino,
  type Calendario,
} from "@/lib/periodo";
import { fechaCorta, nombreDelMes } from "./formato";

type Props = {
  calendario: Calendario;
  /** Hoy, "YYYY-MM-DD". */
  hoy: string;
  accion: AccionFormulario;
  /** Despues de guardar, con lo que hay que avisar. */
  alGuardar: (aviso: string) => void;
};

const CAMPO =
  "cifra w-full rounded-lg border border-borde bg-superficie px-3 py-2 text-sm text-texto transition-colors duration-150 hover:border-texto-tenue";

const soloElMes = (mes: string) => nombreDelMes(mes).split(" ")[0] ?? mes;
const conMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

/**
 * Mover el inicio de un solo mes: el 27 cayo en feriado y el sueldo llego
 * antes, asi que ese mes parte con el. Los demas siguen con el dia de siempre.
 *
 * Ofrece el mes de hoy y el que viene. Cuando ya falta poco para el que viene,
 * propone ese: es cuando llega el sueldo.
 */
export function InicioDeUnMes({ calendario, hoy, accion, alGuardar }: Props) {
  const este = periodoDeFecha(hoy, calendario);
  const siguiente = periodoVecino(este, 1);
  const cercaDelQueViene = hoy >= limitesDelInicio(siguiente.mes, calendario.diaInicio).minimo;

  const [mes, setMes] = useState(cercaDelQueViene ? siguiente.mes : este.mes);
  const guardado = periodoDe(mes, calendario).desde;
  const [desde, setDesde] = useState(guardado);
  const [estado, enviar, pendiente] = useActionState(accion, ESTADO_INICIAL);
  const atendido = useRef<EstadoFormulario | null>(null);

  const siempre = inicioDeSiempre(mes, calendario.diaInicio);
  const { minimo, maximo } = limitesDelInicio(mes, calendario.diaInicio);
  const enRango = desde >= minimo && desde <= maximo;

  // Como quedarian este mes y el anterior con la fecha elegida.
  const nuevo = periodoDe(mes, {
    diaInicio: calendario.diaInicio,
    inicios: [...calendario.inicios.filter((i) => i.mes !== mes), { mes, desde }],
  });
  const anterior = periodoVecino(nuevo, -1);

  useEffect(() => {
    if (!estado.ok || atendido.current === estado) return;
    atendido.current = estado;
    alGuardar(`${conMayuscula(soloElMes(mes))} empieza el ${fechaCorta(desde)}.`);
  }, [estado, mes, desde, alGuardar]);

  return (
    <form action={enviar} className="space-y-3 border-t border-borde p-5">
      <div className="space-y-1">
        <h3 className="text-sm font-bold">¿Un mes te pagaron otro día?</h3>
        <p className="text-sm text-texto-tenue">
          Si el sueldo llegó antes por un feriado, o después, mueve solo ese mes. Los demás siguen igual.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="inicio-mes" className="mb-1 block text-xs font-medium text-texto-tenue">
            Mes
          </label>
          <select
            id="inicio-mes"
            name="mes"
            value={mes}
            onChange={(e) => {
              setMes(e.target.value);
              setDesde(periodoDe(e.target.value, calendario).desde);
            }}
            className={`${CAMPO} capitalize`}
          >
            {[este.mes, siguiente.mes].map((m) => (
              <option key={m} value={m}>
                {nombreDelMes(m)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="inicio-desde" className="mb-1 block text-xs font-medium text-texto-tenue">
            Empezó el
          </label>
          <input
            id="inicio-desde"
            name="desde"
            type="date"
            required
            min={minimo}
            max={maximo}
            value={desde}
            onChange={(e) => setDesde(e.target.value)}
            aria-describedby="vista-inicio"
            aria-invalid={estado.errores.desde ? true : undefined}
            className={CAMPO}
          />
        </div>
      </div>

      <p id="vista-inicio" aria-live="polite" className="text-sm text-texto-tenue">
        {enRango ? (
          <>
            <span className="font-semibold text-texto">{conMayuscula(soloElMes(mes))}</span> va del{" "}
            <span className="cifra font-semibold text-texto">{fechaCorta(nuevo.desde)}</span> al{" "}
            <span className="cifra font-semibold text-texto">{fechaCorta(nuevo.hasta)}</span>, y {soloElMes(anterior.mes)} termina el <span className="cifra">{fechaCorta(anterior.hasta)}</span>.
          </>
        ) : (
          <>
            Elige un día entre el {fechaCorta(minimo)} y el {fechaCorta(maximo)}.
          </>
        )}
      </p>

      {estado.mensaje !== null && !estado.ok && (
        <p role="status" className="text-xs text-peligro">
          {estado.mensaje}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {desde !== siempre && (
          <button
            type="button"
            onClick={() => setDesde(siempre)}
            className="inline-flex min-h-10 cursor-pointer items-center rounded-lg px-3 text-sm font-semibold enlace-luka"
          >
            Volver al {fechaCorta(siempre)}
          </button>
        )}
        <button
          type="submit"
          disabled={pendiente || !enRango || desde === guardado}
          className="boton-luka cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pendiente ? "Guardando…" : "Mover este mes"}
        </button>
      </div>
    </form>
  );
}
