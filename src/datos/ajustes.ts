import type { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fechaDesdeISO, isoDesdeFecha, mesDesdeFecha, rangoDelMesISO } from "@/lib/fecha";
import { DIAS_QUE_SE_MUEVE_EL_INICIO, inicioDeSiempre, limitesDelInicio, type Calendario } from "@/lib/periodo";
import type { ClienteDb } from "./gastos";

export type AjustesPlanos = {
  /** Dia en que empieza el mes de gastos, 1 a 31. */
  diaInicioMes: number;
};

/** Sin fila guardada, el hogar usa el mes calendario. */
export const AJUSTES_POR_OMISION: AjustesPlanos = { diaInicioMes: 1 };

/** Los ajustes del hogar: una fila por hogar, con el hogar como llave. */
export async function leerAjustes(
  hogarId: string,
  db: Pick<PrismaClient, "ajustes"> = prisma,
): Promise<AjustesPlanos> {
  const fila = await db.ajustes.findUnique({
    where: { hogarId },
    select: { diaInicioMes: true },
  });
  return fila ?? AJUSTES_POR_OMISION;
}

export async function definirDiaInicioMes(
  hogarId: string,
  dia: number,
  db: ClienteDb = prisma,
): Promise<AjustesPlanos> {
  return db.ajustes.upsert({
    where: { hogarId },
    update: { diaInicioMes: dia },
    create: { hogarId, diaInicioMes: dia },
    select: { diaInicioMes: true },
  });
}

/**
 * Cuando empieza cada mes del hogar: su dia de siempre y los meses que
 * empezaron otro dia. Con esto se arma cualquier periodo (src/lib/periodo.ts).
 */
export async function leerCalendario(
  hogarId: string,
  db: Pick<PrismaClient, "ajustes" | "inicioDeMes"> = prisma,
): Promise<Calendario> {
  const [{ diaInicioMes }, filas] = await Promise.all([
    leerAjustes(hogarId, db),
    db.inicioDeMes.findMany({ where: { hogarId }, orderBy: { mes: "asc" }, select: { mes: true, desde: true } }),
  ]);
  return {
    diaInicio: diaInicioMes,
    inicios: filas.map((f) => ({ mes: mesDesdeFecha(f.mes), desde: isoDesdeFecha(f.desde) })),
  };
}

/** Un error para mostrar tal cual. */
export class ErrorDeInicio extends Error {}

/**
 * Anota que un mes empezo otro dia, o lo devuelve al de siempre si se elige
 * justo ese. Cambia dos meses a la vez: este empieza ese dia y el anterior
 * termina el dia antes. Los gastos no se tocan: cada uno cuenta en el mes que
 * le toca por su fecha.
 */
export async function definirInicioDeMes(
  hogarId: string,
  mes: string,
  desde: string,
  db: ClienteDb = prisma,
): Promise<Calendario> {
  const { diaInicioMes } = await leerAjustes(hogarId, db);
  const { minimo, maximo } = limitesDelInicio(mes, diaInicioMes);
  if (desde < minimo || desde > maximo) {
    throw new ErrorDeInicio(`Ese día queda muy lejos del de siempre: puede ser hasta ${DIAS_QUE_SE_MUEVE_EL_INICIO} días antes o después.`);
  }

  const mesComoFecha = rangoDelMesISO(mes).desde;
  if (desde === inicioDeSiempre(mes, diaInicioMes)) {
    await db.inicioDeMes.deleteMany({ where: { hogarId, mes: mesComoFecha } });
  } else {
    await db.inicioDeMes.upsert({
      where: { hogarId_mes: { hogarId, mes: mesComoFecha } },
      update: { desde: fechaDesdeISO(desde) },
      create: { hogarId, mes: mesComoFecha, desde: fechaDesdeISO(desde) },
    });
  }
  return leerCalendario(hogarId, db);
}
