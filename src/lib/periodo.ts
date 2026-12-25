import { diasEnMesISO, fechaDesdeISO, isoDesdeFecha, sumarMeses } from "./fecha";

/**
 * El "mes" de gastos: del dia en que te pagan hasta el dia anterior del mes
 * siguiente. Con dia 1 es el mes calendario de siempre.
 *
 * El nombre del periodo es el mes donde cae la mayor parte de sus dias:
 *
 * - Si empieza entre el 1 y el 15, el mes en que EMPIEZA. Con dia 5,
 *   octubre va del 5 de octubre al 4 de noviembre.
 * - Si empieza del 16 en adelante, el mes en que TERMINA. Con dia 27,
 *   noviembre va del 27 de octubre al 26 de noviembre: el sueldo que llega
 *   el 27 de octubre es el de noviembre.
 *
 * La regla depende solo del dia, nunca del largo de cada mes: asi no hay dos
 * periodos con el mismo nombre ni un mes que se salte.
 *
 * Si el dia de inicio no existe en un mes (el 31 en febrero), ese mes empieza
 * en su ultimo dia. Los periodos quedan pegados uno tras otro, sin huecos ni
 * dias repetidos.
 *
 * Un mes suelto puede empezar otro dia: si el 27 cae en feriado, el sueldo
 * llega antes y el mes parte con el (InicioDeMes). El mes anterior termina el
 * dia antes, y los demas siguen como siempre.
 *
 * Todo trabaja con fechas "YYYY-MM-DD", que se comparan bien como texto.
 */

export const DIA_INICIO_MINIMO = 1;
export const DIA_INICIO_MAXIMO = 31;

/** Desde este dia de inicio, el periodo lleva el nombre del mes en que termina. */
export const DIA_NOMBRE_MES_SIGUIENTE = 16;

/**
 * Cuantos dias antes o despues de lo de siempre puede empezar un mes. Alcanza
 * para cualquier feriado largo, y asi ningun mes queda sin dias.
 */
export const DIAS_QUE_SE_MUEVE_EL_INICIO = 10;

/** Un mes que empezo otro dia, porque el sueldo llego antes o despues. */
export type InicioDeMes = {
  /** "YYYY-MM": como se llama el mes. */
  mes: string;
  /** "YYYY-MM-DD": el dia en que empezo de verdad. */
  desde: string;
};

/** Cuando empieza cada mes: el dia de siempre, y los meses que empezaron otro dia. */
export type Calendario = { diaInicio: number; inicios: readonly InicioDeMes[] };

export type Periodo = {
  /** "YYYY-MM": su nombre. Ver la regla arriba. */
  mes: string;
  /** El dia de inicio de siempre con que se armo, 1 a 31. */
  diaInicio: number;
  /** Los meses que empezaron otro dia, si hay: con ellos se arman los vecinos. */
  inicios?: readonly InicioDeMes[];
  /** Primer dia, "YYYY-MM-DD". */
  desde: string;
  /** Ultimo dia, inclusive. */
  hasta: string;
  /** Cuantos dias tiene: entre 28 y 31, salvo que el o el siguiente hayan empezado otro dia. */
  dias: number;
};

const UN_DIA = 86_400_000;
const dosDigitos = (n: number) => String(n).padStart(2, "0");

function validarDia(diaInicio: number): void {
  if (!Number.isInteger(diaInicio) || diaInicio < DIA_INICIO_MINIMO || diaInicio > DIA_INICIO_MAXIMO) {
    throw new Error(`Dia de inicio invalido: ${diaInicio}. Debe estar entre 1 y 31.`);
  }
}

/** "2026-10-27" mas `cantidad` dias. */
export function sumarDias(fecha: string, cantidad: number): string {
  return isoDesdeFecha(new Date(fechaDesdeISO(fecha).getTime() + cantidad * UN_DIA));
}

/** Dias de `desde` a `hasta`: del 27 al 28 es 1. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((fechaDesdeISO(hasta).getTime() - fechaDesdeISO(desde).getTime()) / UN_DIA);
}

/** El dia del mes `mes`, corrido al ultimo si ese mes no lo tiene. */
function diaDelMes(mes: string, dia: number): string {
  return `${mes}-${dosDigitos(Math.min(dia, diasEnMesISO(mes)))}`;
}

/** El mes calendario en que empieza el periodo que se llama `mes`. */
function mesDeInicio(mes: string, diaInicio: number): string {
  return diaInicio >= DIA_NOMBRE_MES_SIGUIENTE ? sumarMeses(mes, -1) : mes;
}

/** El dia en que empieza siempre el periodo que se llama `mes`, sin contar si esa vez empezo otro. */
export function inicioDeSiempre(mes: string, diaInicio: number): string {
  validarDia(diaInicio);
  return diaDelMes(mesDeInicio(mes, diaInicio), diaInicio);
}

/** Desde y hasta que dia se puede mover el inicio de un mes. */
export function limitesDelInicio(mes: string, diaInicio: number): { minimo: string; maximo: string } {
  const siempre = inicioDeSiempre(mes, diaInicio);
  return {
    minimo: sumarDias(siempre, -DIAS_QUE_SE_MUEVE_EL_INICIO),
    maximo: sumarDias(siempre, DIAS_QUE_SE_MUEVE_EL_INICIO),
  };
}

/**
 * El dia en que empieza el periodo que se llama `mes`: el que se anoto para
 * ese mes o, si no hay, el de siempre. Uno que queda muy lejos (se anoto con
 * otro dia de inicio) no cuenta: los meses nunca se cruzan.
 */
function inicioDelMes(mes: string, { diaInicio, inicios }: Calendario): string {
  const anotado = inicios.find((i) => i.mes === mes)?.desde;
  if (anotado === undefined) return inicioDeSiempre(mes, diaInicio);
  const { minimo, maximo } = limitesDelInicio(mes, diaInicio);
  return anotado >= minimo && anotado <= maximo ? anotado : inicioDeSiempre(mes, diaInicio);
}

/** Un dia de inicio suelto es un calendario sin meses distintos. */
function aCalendario(calendario: number | Calendario): Calendario {
  return typeof calendario === "number" ? { diaInicio: calendario, inicios: [] } : calendario;
}

/** El periodo que se llama `mes`. */
export function periodoDe(mes: string, calendario: number | Calendario = 1): Periodo {
  const cuando = aCalendario(calendario);
  const desde = inicioDelMes(mes, cuando);
  const siguiente = inicioDelMes(sumarMeses(mes, 1), cuando);
  return {
    mes,
    diaInicio: cuando.diaInicio,
    ...(cuando.inicios.length > 0 ? { inicios: cuando.inicios } : {}),
    desde,
    hasta: sumarDias(siguiente, -1),
    dias: diasEntre(desde, siguiente),
  };
}

/** El periodo en que cae una fecha. El 2 de noviembre, con dia 27, es noviembre (27 oct – 26 nov). */
export function periodoDeFecha(fecha: string, calendario: number | Calendario = 1): Periodo {
  // El que lleva el nombre del mes de la fecha la contiene, o le toca a uno
  // de al lado: los periodos van uno tras otro, sin huecos.
  let periodo = periodoDe(fecha.slice(0, 7), calendario);
  while (fecha < periodo.desde) periodo = periodoVecino(periodo, -1);
  while (fecha > periodo.hasta) periodo = periodoVecino(periodo, 1);
  return periodo;
}

/**
 * Los calculos aceptan un periodo o un "YYYY-MM" suelto. El mes suelto es el
 * mes calendario (dia 1): es lo que ya usaban y siguen usando los tests.
 */
export function aPeriodo(mes: string | Periodo): Periodo {
  return typeof mes === "string" ? periodoDe(mes, 1) : mes;
}

/** El periodo `salto` meses mas alla (o mas aca, con negativo), con el mismo calendario. */
export function periodoVecino(periodo: Periodo, salto: number): Periodo {
  return periodoDe(sumarMeses(periodo.mes, salto), { diaInicio: periodo.diaInicio, inicios: periodo.inicios ?? [] });
}

/** Si es el mes del calendario, del 1 al ultimo dia: entonces basta su nombre, sin las fechas. */
export function esMesCalendario(periodo: Periodo): boolean {
  return periodo.desde === `${periodo.mes}-01` && periodo.hasta === `${periodo.mes}-${dosDigitos(diasEnMesISO(periodo.mes))}`;
}

export function enPeriodo(fecha: string, periodo: Periodo): boolean {
  return fecha >= periodo.desde && fecha <= periodo.hasta;
}

/** Que dia del periodo es una fecha: el primero es el 1. */
export function diaDelPeriodo(fecha: string, periodo: Periodo): number {
  return diasEntre(periodo.desde, fecha) + 1;
}

/** La fecha del dia `numero` del periodo (el 1 es `desde`). */
export function fechaDelPeriodo(periodo: Periodo, numero: number): string {
  return sumarDias(periodo.desde, numero - 1);
}

/** Rango semiabierto [desde, hasta) en medianoche UTC, para consultar con gte/lt. */
export function rangoDelPeriodo(periodo: Periodo): { desde: Date; hasta: Date } {
  return { desde: fechaDesdeISO(periodo.desde), hasta: fechaDesdeISO(sumarDias(periodo.hasta, 1)) };
}

/**
 * La fecha en que cae, dentro del periodo, algo que vence el dia `dia` de
 * cada mes. Con dia de inicio 27, en noviembre (27 oct – 26 nov) una cuenta
 * que vence el 5 cae el 5 de noviembre, y una que vence el 30, el 30 de
 * octubre.
 *
 * Nunca se sale del periodo: si el dia no existe (el 30 en un periodo que
 * termina el 27 de febrero) queda en el ultimo dia.
 */
export function vencimientoEnPeriodo(periodo: Periodo, dia: number): string {
  const primerMes = periodo.desde.slice(0, 7);
  const enElPrimerMes = diaDelMes(primerMes, dia);
  const fecha = enElPrimerMes >= periodo.desde ? enElPrimerMes : diaDelMes(sumarMeses(primerMes, 1), dia);
  return fecha > periodo.hasta ? periodo.hasta : fecha;
}
