# Control de gastos

App para llevar los gastos mensuales del hogar. Next.js 15 + TypeScript +
Tailwind 4, con los datos en PostgreSQL.

## Lo que necesitas

- Node 24 (el proyecto lo fija en `.nvmrc` y en `package.json`)
- Docker, para levantar Postgres

## Para echarlo a andar

```bash
npm install

cp .env.example .env        # ya viene apuntando al Postgres de docker
npm run db:up               # levanta Postgres en el puerto 5434
npm run db:migrate          # crea las tablas
npm run db:seed             # carga las 13 categorias base
npm run dev                 # http://localhost:3000
```

El puerto es **5434**, no 5432, para no chocar con un Postgres que ya tengas
instalado en la maquina ni con el de otro proyecto en el 5433. Solo escucha en
tu Mac: nadie mas de tu red puede conectarse.

**Docker Desktop tiene que estar corriendo** antes de `npm run db:up`. Si la
migracion falla con `P1001: Can't reach database server`, es eso: no hay Postgres
escuchando. `docker compose ps` te dice si el contenedor quedo `healthy`.

## Comandos

| Comando | Para que |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de produccion |
| `npm run typecheck` | Revisa los tipos sin compilar |
| `npm run test` | Todos los tests |
| `npm run test:unit` | Solo logica pura: rapido, sin base de datos |
| `npm run test:db` | Solo integracion contra Postgres |
| `npm run db:up` / `db:down` | Prende y apaga Postgres (`up` espera a que quede sano) |
| `npm run db:migrate` | Aplica migraciones pendientes |
| `npm run db:seed` | Carga o actualiza las categorias base |
| `npm run db:studio` | Explorador visual de la base |
| `npm run db:reset` | Borra todo y vuelve a migrar y sembrar |
| `npm run ejemplos:bandeja` | Llena la bandeja «Por revisar» con comprobantes de ejemplo (`-- --quitar` los saca) |
| `npm run correos:probar -- correo.eml` | Muestra como lee Luka un correo guardado (`--guardar --correo tu@gmail.com` lo deja «Por revisar») |
| `npm run cartola:probar -- cartolas/cartola.pdf` | Muestra como lee Luka una cartola en PDF y si cuadra (`--guardar --correo tu@gmail.com` la anota, `--volcar` deja su texto) |
| `curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/tareas/diaria` | Corre a mano la tarea de cada mañana: revisa el buzon y manda el resumen diario |

Los tests van separados en dos proyectos a proposito: mientras trabajas en una
seccion corres solo la que toca con `test:unit` o `test:db`, en vez de la suite
completa.

Los tests de integracion **no tocan tu base de trabajo**. Usan
`control_gastos_test`, que se crea sola la primera vez, y truncan las tablas
entre tests.

## Decisiones que conviene saber

**Los montos son enteros.** El peso chileno no tiene decimales, asi que `monto`
es `Int` en pesos. Ademas evita arrastrar `Decimal`, que no serializa directo
entre servidor y cliente en Next.js. Hay un `CHECK (monto > 0)` en la base: un
gasto de cero no es un gasto.

**Las fechas son `DATE`, sin hora.** Esto trae una trampa real: en Chile
(UTC−3) la medianoche UTC del 1 de octubre cae el 30 de septiembre. Si formateas
con `getDate()` el dia se corre uno hacia atras. Por eso todo pasa por
`src/lib/fecha.ts`, que construye y lee siempre en UTC. Hay un test que deja el
error a la vista: `isoDesdeFecha` da `2026-10-01` donde los metodos locales dan
`2026-09-30`.

**Los rangos de mes son semiabiertos**, `[desde, hasta)`. Asi la consulta es
`fecha >= 2026-10-01 AND fecha < 2026-11-01` y no hay que calcular el ultimo dia
del mes ni preocuparse de febrero.

**Un mes puede empezar otro dia.** El dia de inicio es uno solo (`ajustes`), pero
si cae en feriado el sueldo llega antes y ese mes parte con el. La excepcion va en
`inicios_de_mes`, una fila por mes movido, hasta 10 dias antes o despues; el mes
anterior termina el dia antes. Los gastos no se tocan: siguen con su fecha de
verdad y cuentan en el mes que les toca. Todo sale de `leerCalendario`
(`src/datos/ajustes.ts`) y `src/lib/periodo.ts`, asi que el panel, los informes, la
bandeja y el resumen por correo cortan el mes en el mismo dia. Las cuentas por
pagar vencen en su fecha de siempre: la luz no se adelanta porque te pagaron antes.
Se prueba con `npm run test:unit -- periodo` y `npm run test:db -- ajustes`.

**Las categorias no se borran, se desactivan.** La llave foranea es
`ON DELETE RESTRICT`, asi que una categoria con gastos no se puede eliminar y
queda historia consistente. Para sacarla de la vista se pone `activa = false`.

**`SUM` de un mes vacio devuelve `NULL`, no 0.** La capa de dominio lo
normaliza; si consultas la base a mano, tenlo presente.

**El dominio no conoce Prisma.** `src/dominio/` recibe datos planos y devuelve
datos planos. Eso permite probar toda la logica de calculo y validacion sin
levantar Postgres, y es lo que hace que `test:unit` corra en un segundo.

**Las funciones de `src/datos/` reciben el cliente por parametro**, con el
singleton por omision. Asi los tests de integracion le pasan el cliente que
apunta a la base `_test` y nunca tocan la base de trabajo.

**El informe se reparte por bloques de siete dias, no por semanas de
calendario.** "Primeros siete dias, segundos siete" se alinea con como llega y
se gasta la plata, y no cambia de forma segun en que dia de la semana caiga
el 1.

**Cuando no hay con que comparar, la variacion es `null`, no cero ni infinito.**
Un mes anterior sin gastos no significa que subiste un 100%: significa que no
hay comparacion, y la interfaz lo dice asi.

**La tabla de gastos del informe es de solo lectura.** El boton de eliminar
solo se dibuja cuando se le pasa una accion: ofrecer un boton que no hace lo
que dice es peor que no ofrecerlo.

**Una cuenta pagada se convierte en gasto, en una transaccion.** Al marcarla
pagada se crea el Gasto con la fecha real de pago y la categoria de la cuenta,
y las dos cosas quedan o no queda ninguna. Asi se anota una sola vez y el total
del mes cuadra solo. El monto se puede corregir al pagar: la cuenta de la luz
nunca llega igual a lo presupuestado.

El gasto queda en el mes en que se **pago**, no en el mes de la cuenta. Una
cuenta de septiembre pagada en octubre sale en los gastos de octubre, que es
cuando salio la plata.

**Las cuentas mensuales se regeneran al abrir el mes.** Se copian las del mes
anterior marcadas `mensual`, con el monto que de verdad se pago, que es mejor
referencia que el original. Es idempotente gracias al indice unico
`(nombre, mes)`: recargar la pagina o tener dos pestanas abiertas no duplica
nada.

**Las fotos de boletas van en `boletas/`, fuera del repositorio.** Tres reglas
que importan porque eso recibe archivos de afuera: el nombre lo genera el
servidor y el del navegador no se usa ni para derivarlo; antes de guardar se
miran los primeros bytes, porque el tipo declarado se puede mentir; y al
servir, el nombre pedido tiene que calzar con el patron exacto que generamos.

Para respaldar hace falta copiar `boletas/` ademas de la base. Si borras esa
carpeta, las fotos se pierden aunque la base siga intacta.

**El sueldo se guarda por vigencia, no como un monto editable.** Cada vez que
cambia se agrega una fila con el mes desde el que rige, y para un mes dado vale
la mas reciente que no sea posterior. Asi un aumento en marzo no reescribe lo
que ganabas en febrero, y el historial de meses viejos sigue siendo cierto.

**Las deudas guardan el mes de la PRIMERA cuota, no "cuotas pagadas".** Las dos
cosas son equivalentes, pero el mes no se pone viejo: en noviembre la app sola
sabe que vas una cuota mas adelante, sin que tengas que marcar nada cada mes.
El costo es que asume que las cuotas se pagan al dia, que para planificar el mes
es lo correcto: la cuota te la van a cobrar igual.

**Una cuota NO se registra tambien como gasto.** Las cuotas se calculan aparte
desde las deudas; si ademas la anotas como gasto, se cuenta dos veces.

**Los colores de categoria tienen que rendir en los dos modos.** La misma
barra se dibuja sobre fondo claro y sobre fondo oscuro, asi que cada color
necesita 3:1 contra ambos. Eso obliga a una banda de luminancia estrecha (mas o
menos 0.15 a 0.30), que descarta tanto los tonos 700 como los 400. Hay un test
que lo verifica categoria por categoria.

**La tabla de gastos se renderiza dos veces**: tarjetas en celular, tabla en
escritorio. La alternativa era scroll horizontal, y ahi el monto —lo que uno
viene a mirar— queda fuera de pantalla. La version oculta usa `display:none`,
asi que el lector de pantalla tampoco la anuncia dos veces.

**Un archivo `"use server"` solo puede exportar funciones async.** Por eso el
tipo y el estado inicial del formulario viven en `src/dominio/formulario.ts` y
no junto a las acciones: exportar una constante desde ahi rompe el build.

**El promedio diario del mes en curso divide por dias transcurridos**, no por
los del mes completo: dividir $300.000 por 31 un dia 5 daria una cifra sin
sentido. El resumen expone `diasConsiderados` para poder explicarlo en pantalla.

**Los comprobantes por correo se leen primero con plantillas y despues con
IA.** Es la seccion A de "Gastos que llegan solos": el lector, todavia sin buzon
ni base. Una plantilla (`src/dominio/plantillas/`) dice como leer un tipo de
correo de un remitente: rapido, gratis y siempre igual. Lo que ninguna sabe
leer, y trae un monto, lo lee Claude Haiku (`src/lib/leer-con-ia.ts`), pero
antes se borran RUT, numeros de cuenta (quedan los ultimos 4), correos,
telefonos, enlaces, direcciones y nombres. Si la IA da un monto que no aparece
en el correo, no se acepta. Sin `ANTHROPIC_API_KEY` el lector funciona igual,
solo con plantillas. Para agregar un banco o una tienda: un archivo como
`santander.ts`, sus ejemplos en `tests/fixtures/comprobantes/` (siempre con
datos inventados) y su caso en `tests/unit/plantillas.test.ts`. Se prueba con
`npm run test:unit -- comprobantes plantillas`.

**Lo que llega de un comprobante no suma hasta que alguien lo confirma.** Es la
seccion B: cada lectura queda como un `Movimiento` y va a la bandeja «Por
revisar», arriba del panel. Las reglas (`src/dominio/movimientos.ts`) cuidan
que el mes no se infle: el mismo correo dos veces es un solo movimiento (la
huella es unica por hogar); un ingreso, un traspaso entre cuentas del hogar, el
pago de la tarjeta y un giro quedan fuera con el motivo a la vista; la boleta de
la tienda y el aviso del banco de la misma compra se juntan; si ya hay un gasto
con el mismo monto dos dias antes o despues, se pregunta si es el mismo; una
compra en cuotas se propone como deuda; y lo que calza con una cuenta o una
cuota por pagar se propone pagarla, que es lo que crea su gasto. Confirmar crea
el gasto y cierra el movimiento en una sola transaccion, y si despues se borra
ese gasto el movimiento no vuelve. Las reglas de comercio («Lider →
Supermercado») las crea quien revisa. Para verla sin correos todavia:
`npm run ejemplos:bandeja`. Se prueba con `npm run test:unit -- movimientos` y
`npm run test:db -- movimientos`.

**Cada comprobante llega desde un correo confirmado y queda en su cuenta.** Es
la seccion C. En Hogar, cada persona agrega sus bancos con sus cuentas y
tarjetas (solo los ultimos 4 digitos) y registra los correos donde le llegan
los comprobantes, de cualquier proveedor: cada uno se confirma con un codigo de
6 numeros que llega a ese correo (se guarda su huella, nunca el codigo), y el
de Google con que entra ya cuenta como suyo. Luka nunca pide la contrasena de
un correo. Cada persona tiene su direccion de Luka, el correo del buzon con una
clave al azar (`luka.support.app+k7q2m9xa4p@gmail.com`), y Luka le muestra los
pasos de Gmail, Outlook, iCloud, Yahoo u otro (reconoce Google Workspace y
Microsoft 365 por el MX de un dominio propio) con los remitentes de sus bancos
y tiendas. El buzon se lee por IMAP con la misma cuenta y contrasena de
aplicacion con que Luka manda los codigos (`src/lib/buzon-imap.ts`); solo toca
los correos que van a una direccion con clave, y los borra despues de leerlos.
Las reglas del buzon (`src/dominio/buzon.ts`): un correo reenviado desde una
direccion que no esta confirmada no crea nada; uno reenviado a mano tiene que
traer la firma de ese correo (DKIM o DMARC, segun el Authentication-Results del
servidor del buzon), porque cualquiera puede escribir «De: tu correo»; el
mismo correo dos veces es un solo movimiento (tambien reenviado a mano, o como
archivo adjunto); y cada comprobante va a la cuenta o tarjeta del hogar que
calza por banco y ultimos 4 digitos, o a ninguna si no hay certeza. Cuando
Gmail pide permiso para reenviarle a Luka, y lo pide uno de los correos
confirmados de esa persona, Luka abre el enlace y lo da sola
(`src/lib/permiso-de-gmail.ts`): solo si el enlace es de Gmail y nunca el de
cancelar. Si no pudo, el asistente muestra «Dar el permiso» con ese enlace (o el
codigo, con el Gmail de antes). Lo que va llegando a cada buzon queda anotado
(quien lo mando y que paso, nunca el correo). Por ahora el buzon se revisa con
«Revisar ahora» en Hogar: si Luka corre en tu Mac y en la nube a la vez,
revisalo desde uno solo, porque el primero que lee un correo se lo lleva. Para
probar con un correo de verdad sin el buzon:
`npm run correos:probar -- comprobante.eml`. Se prueba con
`npm run test:unit -- correos bancos permiso` y
`npm run test:db -- buzon correos-registrados cuentas-bancarias`.

**La cartola del mes cuadra el mes y trae lo que no tuvo aviso.** Es la
seccion D, con Santander y Consorcio. La cartola llega en un PDF con clave
(Santander: el RUT sin puntos, sin guion y sin el digito verificador;
Consorcio: solo los ultimos 4 digitos del RUT del titular, sin el digito
verificador). Cada persona la
escribe una vez en Hogar, en la ficha de su banco, y Luka la guarda cifrada
(AES-256-GCM, con una llave que sale de `CLAVE_DOS_PASOS`) y nunca la muestra.
Con la clave guardada, la cartola que llega al buzon se lee sola; sin ella, el
correo espera en el buzon y queda anotado que falta la clave. Tambien se puede
subir a mano desde la misma ficha. Las plantillas
(`src/dominio/cartolas/santander.ts` y `consorcio.ts`) leen cada fila por la
posicion de su texto en la pagina, y antes de anotar nada se cuadra: los cargos y los abonos tienen
que sumar lo que dice el resumen del banco, y cada saldo que imprime el banco tiene que
calzar. Si no cuadra, no se anota nada. La de Consorcio no dice "Consorcio"
en ninguna parte (va en el logo) y no trae los movimientos de cada dia en el
orden en que pasaron: se reconoce por su forma y se ordena siguiendo los saldos.
Cada fila es un movimiento mas: lo que
ya llego por correo se reconoce (mismo monto y sentido, hasta 3 dias de
diferencia, la misma cuenta y, en las transferencias, un nombre en comun) y se
junta con el, sin duplicarse. La tarjeta de debito cuenta como su cuenta
(`sonLaMismaPlata`): Consorcio avisa cada compra con los 4 digitos de la tarjeta
y la cartola la anota con los de la cuenta; la misma cartola dos veces no anota nada la
segunda. Para probar con una cartola de verdad, sin el buzon:
`npm run cartola:probar -- cartolas/cartola.pdf`. La carpeta `cartolas/` no va
al repositorio, porque lo que pongas ahi tiene tus datos. Para ensenarle a Luka
la cartola de otro banco, `--volcar` deja el texto de cada pagina con su
posicion. Se prueba con `npm run test:unit -- cartola` y
`npm run test:db -- cartolas`.

**Lo principal es reenviar: nada que configurar.** Es la seccion E. En Inicio
(hasta que llega el primer aviso) y en Hogar, la persona ve su direccion de
Luka con «Copiar» y «Guardar "Luka" en mis contactos», que descarga la tarjeta
`Luka.vcf` (`/hogar/contacto`): con el contacto guardado, reenviar un aviso del
banco desde el celular es escribir «Luka». Para quien no quiere reenviar cada
aviso queda, plegado en Hogar, el asistente «Que tus gastos lleguen solos»: la
persona toca sus bancos; en Gmail agrega su direccion de Luka para reenviar (un
boton abre la pantalla exacta, y el permiso que pide Gmail lo da Luka sola); y
crea el filtro: otro boton abre Gmail con el filtro empezado y sus bancos ya
escritos en «De», y solo falta marcar «Reenviar a». Con otro correo, los dos
ultimos son una sola regla. Luka no entra al correo de nadie: leerlo directo,
o crear el filtro por la persona, exige permisos de Google que piden una
auditoria de seguridad cada año. De los bancos sin
plantillas, el filtro lleva su dominio (`bci.cl`), asi que sus avisos llegan
igual y los lee la IA. Las cuentas y tarjetas no se
escriben: con el primer aviso que llega reenviado, Luka la deja en «Tus bancos
y tarjetas», como de quien lo reenvio (`cuentaQueSeAprende`), solo si lo leyo
una plantilla y los 4 digitos son de una cuenta de ese banco. Si el aviso no
dice el tipo, queda «Cuenta», y la cartola lo precisa (y deja la cuenta, si no
estaba). Cada banco dice distinto de donde salio: los cargos, abonos y
transferencias traen los 4 de la cuenta, y una compra con tarjeta (la de
debito de Consorcio, por ejemplo) los de la tarjeta, que queda como otra
entrada del mismo banco. Cuando llega una cartola sin su clave, se pide en
Inicio y se lee al
tiro. El buzon se revisa solo al abrir el panel y cada mañana, con la tarea de
`vercel.json` (`/api/tareas/diaria`, protegida con `CRON_SECRET`), que ademas
manda el resumen diario: lo que se anoto ayer, lo que espera en «Por revisar»
y las cuentas por vencer, uno por dia y solo si hay algo nuevo que contar. Si lo
unico es lo que ya esperaba en «Por revisar», se recuerda una vez por semana
(`tocaElResumen`), no cada mañana. Se apaga en Hogar. En tu computador y en las vistas previas de Vercel el buzon no se
revisa solo (`BUZON_AUTOMATICO`), para no llevarse los correos de la version
publicada. Se prueba con
`npm run test:unit -- conectar contacto` y `npm run test:db -- conectar`.

## Sobre las dependencias

`npm audit` deja **3 avisos altos** que no se pueden cerrar hoy, y es a
proposito:

`deepmerge-ts` -> `@prisma/config` -> `prisma`. El aviso es agotamiento de pila
al combinar objetos recursivos
([GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx)). Se
corrige en deepmerge-ts 8, pero `@prisma/config` lo fija exacto en 7.1.5 y
Prisma solo lo sube en la version 8, que esta en release candidate.

Se deja asi porque en la practica el riesgo es nulo: lo unico que `@prisma/config`
combina es nuestro propio `prisma.config.ts`, que es un objeto plano y no viene
de ninguna parte externa. Ademas `prisma` es dependencia de desarrollo, no entra
al bundle de la app. Forzar el salto de major sobre una dependencia pineada
agrega mas riesgo del que saca.

Lo que si se arreglo:

- **zod 4.6.7** en vez de 3.x. El aviso de agotamiento de memoria al validar
  colecciones grandes si importa, porque zod valida entrada del usuario. Salio
  gratis porque todavia no hay codigo que lo use.
- **vitest 5** en vez de 2. Cierra las dos criticas (servidor de la UI y
  `tinypool`).
- **postcss forzado a 8.5.x** con `overrides`. Next 15.5.28 fija internamente
  postcss 8.4.31, que es vulnerable; el override lo sube en todo el arbol.

El `package-lock.json` no viene en el repo a proposito: se genero en Linux y le
faltaban los binarios opcionales de Apple Silicon. Lo crea tu `npm install`.

## Estructura

```
prisma/
  schema.prisma      Modelos: Categoria, Gasto, enum MedioPago
  seed.ts            13 categorias base, idempotente (upsert por nombre)
  ejemplos-por-revisar.ts  Comprobantes de ejemplo para ver la bandeja en local
  probar-correo.ts   npm run correos:probar: como lee Luka un .eml
  probar-cartola.ts  npm run cartola:probar: como lee Luka una cartola en PDF
vercel.json          La tarea de cada mañana (/api/tareas/diaria)
src/
  app/
    acciones/        Server Actions (crear y eliminar gastos)
  componentes/       Interfaz. Los de presentacion reciben datos planos
    iconos.ts        Trazados SVG como datos (sin dependencia de iconos)
    Icono.tsx        Los dibuja
  dominio/           Logica pura: no importa Prisma, se prueba sin base de datos
    esquemas.ts      Validacion con Zod y mensajes en espanol
    resumen.ts       Agregacion mensual por categoria
    balance.ts       Secuencia del mes y calculo de cuotas
    cuentas.ts       Cuentas por pagar: vencimientos y regeneracion mensual
    informe.ts       Comparacion entre meses, medios de pago y reparto semanal
    categorias-base.ts  Las 13 categorias y su paleta
    formulario.ts    Tipos del estado de los formularios
    comprobantes/    El lector de comprobantes por correo: tipos, normalizar,
                     limpiar datos personales y el lector (plantillas y luego IA)
    plantillas/      Como leer cada banco y tienda sin IA
    movimientos.ts   Las reglas de lo que llega: que queda fuera, que se junta,
                     que se pregunta y que se propone
    bandeja.ts       Los datos planos que dibuja la bandeja «Por revisar»
    bancos.ts        Catalogo de bancos, sus remitentes y a que cuenta va cada
                     comprobante
    correos-registrados.ts  Los correos de cada persona: proveedor, codigo y
                     los pasos de cada proveedor
    buzon.ts         La direccion de Luka, las firmas, quien reenvio el correo
                     y la confirmacion de Gmail
    cartolas/        La cartola del mes: la plantilla de cada banco, el cuadre
                     con sus totales y como queda cada fila
    conectar.ts      El asistente para conectar el correo y el resumen diario
    contacto.ts      La tarjeta del contacto «Luka» (vCard) para el celular
  datos/             Acceso a Prisma. Recibe el cliente por parametro
    gastos.ts
    categorias.ts
    movimientos.ts   Registrar lo que llega, la bandeja, confirmar y deshacer
    bancos.ts        Las cuentas y tarjetas del hogar
    correos-registrados.ts  Registrar y confirmar correos con su codigo
    buzon.ts         Procesar lo que llega al buzon y la direccion de cada persona
    cartolas.ts      Leer una cartola y anotar sus filas, y la clave de su PDF
    conectar.ts      Los bancos de cada persona, la cartola que espera su clave
                     y el resumen diario
  lib/
    prisma.ts        Cliente singleton, para no agotar el pool en dev
    fecha.ts         Helpers de fecha UTC y rangos de mes
    dinero.ts        Formateo y parseo de pesos
    env.ts           Carga de .env (Prisma y Vitest no lo hacen solos)
    url-db.ts        Deriva la URL de la base de pruebas
    contraste.ts     Calculo de contraste WCAG, usado por los tests del tema
    boletas.ts       Guardado seguro de las fotos de boletas
    leer-con-ia.ts   Lectura de comprobantes con Claude Haiku (opcional)
    correo-entrante.ts  Abrir un correo (MIME, PDF y correos adjuntos)
    buzon.ts         La configuracion del buzon
    buzon-imap.ts    El buzon por IMAP: listar, traer y borrar
    mx.ts            Los MX de un dominio, para reconocer su proveedor
    cartola-pdf.ts   Abrir el PDF de la cartola, con su clave, y sacar su texto
    claves-de-cartola.ts  Cifrar y descifrar la clave del PDF
    automatico.ts    Lo que Luka hace sola: si revisa el buzon y el secreto
                     de la tarea de cada mañana
tests/
  unit/              Logica pura
  db/                Integracion contra Postgres
  fixtures/
    comprobantes/    Correos de ejemplo por banco y tienda, con datos inventados
    correos/         Arma esos ejemplos como llegan al buzon (MIME, PDF, reenvios)
    cartolas/        Cartolas de ejemplo, con datos inventados, y una con clave
```

## Estado

- [x] Seccion 1: base, esquema, migracion y seed
- [x] Seccion 2: API y logica de dominio
- [x] Seccion 3: interfaz del dashboard
- [x] Seccion 4: sueldo, deudas en cuotas y balance mensual
- [x] Seccion 5: cuentas por pagar y fotos de boletas
- [x] Seccion 6: navbar e informe mensual
- [ ] Seccion 7: login con Google y autoria
- [ ] Seccion 8: despliegue (y mover las boletas a object storage)
- [x] Seccion 9: resumen diario por correo (en la seccion E)
- [ ] Mas adelante: presupuestos por categoria
- [x] Gastos que llegan solos, seccion A: lector de comprobantes (plantillas + IA)
- [x] Gastos que llegan solos, seccion B: movimientos y la bandeja «Por revisar»
- [x] Gastos que llegan solos, seccion C: bancos, correos confirmados y el buzon
- [x] Gastos que llegan solos, seccion D: la cartola del mes (Santander y Consorcio)
- [x] Gastos que llegan solos, seccion E: conectar el correo, el buzon solo y el resumen diario
- [ ] Gastos que llegan solos, seccion F: Claude como copiloto
      en Claude
