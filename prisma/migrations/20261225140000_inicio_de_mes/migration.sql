-- Un mes puede empezar otro dia: si el dia de pago cae en feriado, el sueldo
-- llega antes y ese mes parte con el. Aqui queda solo la excepcion; sin fila,
-- el mes empieza el dia de siempre (ajustes.dia_inicio_mes).

CREATE TABLE "inicios_de_mes" (
    "hogar_id" TEXT NOT NULL,
    "mes" DATE NOT NULL,
    "desde" DATE NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inicios_de_mes_pkey" PRIMARY KEY ("hogar_id","mes")
);

ALTER TABLE "inicios_de_mes" ADD CONSTRAINT "inicios_de_mes_hogar_id_fkey" FOREIGN KEY ("hogar_id") REFERENCES "hogares"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- El mes se guarda como su dia 1, igual que en las cuentas y los sueldos.
ALTER TABLE "inicios_de_mes"
    ADD CONSTRAINT "inicios_de_mes_dia_uno" CHECK (EXTRACT(DAY FROM "mes") = 1);

-- El limite exacto depende del dia de inicio del hogar y lo pone la app
-- (src/lib/periodo.ts). Esto solo ataja una fecha de otro mes: lo mas lejos
-- que puede empezar es 10 dias antes del 16 del mes anterior, o 10 despues
-- del 15 del mismo mes.
ALTER TABLE "inicios_de_mes"
    ADD CONSTRAINT "inicios_de_mes_cerca_del_mes" CHECK ("desde" BETWEEN "mes" - 26 AND "mes" + 24);
