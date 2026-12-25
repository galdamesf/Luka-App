import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { HOGAR_INICIAL, clienteDePrueba, limpiar } from "./base";
import { ErrorDeInicio, definirDiaInicioMes, definirInicioDeMes, leerAjustes, leerCalendario } from "@/datos/ajustes";
import { crearGasto, listarGastosDelMes } from "@/datos/gastos";
import { serieHistorica } from "@/datos/historico";
import { fechaDesdeISO } from "@/lib/fecha";
import { periodoDe } from "@/lib/periodo";

let prisma: PrismaClient;

beforeAll(async () => {
  prisma = clienteDePrueba();
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await limpiar(prisma);
});

describe("ajustes", () => {
  test("sin fila guardada, el mes es el calendario", async () => {
    expect(await leerAjustes(HOGAR_INICIAL, prisma)).toEqual({ diaInicioMes: 1 });
  });

  test("guardar el dia lo deja leido, y guardarlo de nuevo no crea otra fila", async () => {
    await definirDiaInicioMes(HOGAR_INICIAL, 27, prisma);
    await definirDiaInicioMes(HOGAR_INICIAL, 15, prisma);
    expect(await leerAjustes(HOGAR_INICIAL, prisma)).toEqual({ diaInicioMes: 15 });
    expect(await prisma.ajustes.count()).toBe(1);
  });

  test("la base rechaza un dia fuera de 1 a 31 y una segunda fila del mismo hogar", async () => {
    await expect(prisma.ajustes.create({ data: { hogarId: HOGAR_INICIAL, diaInicioMes: 32 } })).rejects.toThrow();
    await prisma.ajustes.create({ data: { hogarId: HOGAR_INICIAL, diaInicioMes: 27 } });
    await expect(prisma.ajustes.create({ data: { hogarId: HOGAR_INICIAL, diaInicioMes: 5 } })).rejects.toThrow();
  });
});

describe("un mes que empezo otro dia", () => {
  beforeEach(async () => {
    await definirDiaInicioMes(HOGAR_INICIAL, 27, prisma);
  });

  test("sin ninguno, el calendario es solo el dia de siempre", async () => {
    expect(await leerCalendario(HOGAR_INICIAL, prisma)).toEqual({ diaInicio: 27, inicios: [] });
  });

  test("el sueldo llego el 24: los gastos desde ese dia pasan a enero, con su fecha de verdad", async () => {
    const { id: categoriaId } = await prisma.categoria.create({
      data: { hogarId: HOGAR_INICIAL, nombre: "Cuentas", color: "#0F766E", icono: "zap" },
    });
    for (const [fecha, monto] of [["2026-12-23", 7_680], ["2026-12-24", 35_868], ["2026-12-25", 43_210]] as const) {
      await crearGasto(
        HOGAR_INICIAL,
        { fecha, monto, descripcion: `Del ${fecha}`, categoriaId, medioPago: "DEBITO", notas: null },
        prisma,
      );
    }
    const delMes = async (mes: string) => {
      const periodo = periodoDe(mes, await leerCalendario(HOGAR_INICIAL, prisma));
      return (await listarGastosDelMes(HOGAR_INICIAL, periodo, prisma)).map((g) => g.fecha);
    };
    expect(await delMes("2026-12")).toEqual(["2026-12-25", "2026-12-24", "2026-12-23"]);
    expect(await delMes("2027-01")).toEqual([]);

    const calendario = await definirInicioDeMes(HOGAR_INICIAL, "2027-01", "2026-12-24", prisma);
    expect(calendario).toEqual({ diaInicio: 27, inicios: [{ mes: "2027-01", desde: "2026-12-24" }] });
    expect(await delMes("2026-12")).toEqual(["2026-12-23"]);
    expect(await delMes("2027-01")).toEqual(["2026-12-25", "2026-12-24"]);

    // El historico de los informes los cuenta igual.
    const serie = await serieHistorica(HOGAR_INICIAL, "2027-01", 2, prisma, calendario);
    expect(serie.map((p) => [p.mes, p.gastos])).toEqual([["2026-12", 7_680], ["2027-01", 79_078]]);
  });

  test("moverlo de nuevo lo reemplaza, y elegir el dia de siempre lo quita", async () => {
    await definirInicioDeMes(HOGAR_INICIAL, "2027-01", "2026-12-24", prisma);
    await definirInicioDeMes(HOGAR_INICIAL, "2027-01", "2026-12-23", prisma);
    expect((await leerCalendario(HOGAR_INICIAL, prisma)).inicios).toEqual([{ mes: "2027-01", desde: "2026-12-23" }]);
    await definirInicioDeMes(HOGAR_INICIAL, "2027-01", "2026-12-27", prisma);
    expect(await prisma.inicioDeMes.count()).toBe(0);
  });

  test("muy lejos del dia de siempre no se guarda, y la base rechaza una fecha de otro mes", async () => {
    await expect(definirInicioDeMes(HOGAR_INICIAL, "2027-01", "2026-12-16", prisma)).rejects.toThrow(ErrorDeInicio);
    await expect(definirInicioDeMes(HOGAR_INICIAL, "2027-01", "2027-01-07", prisma)).rejects.toThrow(ErrorDeInicio);
    expect(await prisma.inicioDeMes.count()).toBe(0);
    const fila = { hogarId: HOGAR_INICIAL, mes: fechaDesdeISO("2027-01-01"), desde: fechaDesdeISO("2026-10-24") };
    await expect(prisma.inicioDeMes.create({ data: fila })).rejects.toThrow();
    await expect(
      prisma.inicioDeMes.create({ data: { ...fila, mes: fechaDesdeISO("2027-01-02"), desde: fechaDesdeISO("2026-12-24") } }),
    ).rejects.toThrow();
  });

  test("es del hogar: mover el de uno no mueve el del otro", async () => {
    const otro = await prisma.hogar.create({ data: { nombre: "Otro" } });
    await definirInicioDeMes(HOGAR_INICIAL, "2027-01", "2026-12-24", prisma);
    expect(await leerCalendario(otro.id, prisma)).toEqual({ diaInicio: 1, inicios: [] });
  });
});
