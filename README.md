# La Bolilla · Loterías con Stripe

Un sistema de loterías online, en pesos argentinos, con dos roles:

- **El admin** crea loterías: nombre, fecha y hora del sorteo, precio del
  boleto, premio y cantidad de números. Puede haber varias activas a la vez.
  A la hora del cierre ejecuta el sorteo, y después registra la
  transferencia del premio al **CBU/CVU** del ganador.
- **El jugador** entra con un **enlace mágico**, carga en su perfil el CBU o
  CVU donde cobraría, elige un número libre en la grilla (o «Elegime uno»)
  y paga con **Stripe Checkout**. Ve sus boletos y los resultados, y puede
  **comprobar el sorteo** en su navegador.

La venta cierra **10 minutos antes del sorteo**. El boleto existe recién
cuando Stripe confirma el pago. Si dos personas pagan el mismo número a la
vez, la base deja entrar a una y a la otra **se le devuelve el pago solo**.

La portada se diseñó con la skill `frontend-design`. La idea es el objeto más
reconocible de la lotería argentina: la bolilla de madera que sale del
bolillero. La grilla de números, el resultado y el logo son bolillas; el
resto es papel de boleto.

Es un sitio de práctica: los pagos son de prueba en Stripe y no hay premios
reales. El enunciado original está en [README-enunciado.md](README-enunciado.md).

## Demo

**https://la-bolilla-lottery.onrender.com** (plan gratuito: si estuvo un rato
sin visitas, tarda unos 50 segundos en despertar).

| Para entrar como | Email |
|------------------|-------|
| Admin | `admin@demo.test` |
| Jugadora con boletos (ganó una lotería) | `ana@bolilla.test` |
| Jugador con boletos | `beto@bolilla.test` |
| Jugador nuevo | cualquier otro, por ejemplo `tu-nombre@demo.test` |

La demo no manda mails de verdad: el enlace para entrar y los avisos
aparecen en la **bandeja de demo** (`/bandeja`). Para pagar, la tarjeta de
prueba argentina `4000 0003 2000 0021`, una fecha futura y cualquier código.

## Stack

| Capa | Tecnología |
|------|------------|
| Frontend | Next.js 16 (App Router, Cache Components) + TypeScript + Tailwind 4, `GlobalContext` con el usuario y su rol |
| Base de datos | MongoDB, driver nativo con un singleton en `lib/db.ts`, base `lottery`, dinero en centavos |
| Pagos | Stripe Checkout (en ARS) + webhook firmado; devoluciones automáticas |
| Auth | Enlace mágico + JWT (`jose`) en una cookie `httpOnly`, con el rol |
| Rutas | `proxy.ts` por rol, y el rol se vuelve a comprobar en el servidor |
| Correo | Nodemailer a MailHog en local; bandeja en la base en la demo |
| Tipografía | Big Shoulders Display (números y títulos) y Atkinson Hyperlegible Next (texto), servidas desde el propio sitio (licencia OFL) |

## Cómo funciona

```
Jugador                 API (Next.js)                    Stripe                 MongoDB
   │ elige el 07  ──────► /api/lotteries/:id/checkout
   │                      ¿se vende? (cierre − 10 min, reloj del servidor)
   │                      ¿número libre? ¿tiene CBU/CVU?
   │                      crea la sesión ──────────────► Checkout Session
   │ ◄────────────────── URL de pago                                         payments: pending
   │ paga con tarjeta ─────────────────────────────────► cobra
   │                      /api/stripe/webhook ◄───────── checkout.session.completed (firmado)
   │                      inserta el boleto ───────────────────────────────► tickets (lotteryId+number ÚNICO)
   │                        ├─ entró: boleto + mail                          payments: paid
   │                        └─ el número ya era de otro: devolución ───────► refunds   payments: refunded
   │ vuelve a /checkout/exito → /api/checkout/verify (si el webhook se demora, confirma desde acá)

Admin, a la hora del sorteo → /api/lotteries/:id/draw
   1. cierra en Stripe los pagos a medias (los ya pagados entran)
   2. ganador = vendidos[ SHA-256(semilla:id:vendidos) mod cantidad ]
   3. lotería «drawn», se revela la semilla, mail a cada participante
Después → /api/lotteries/:id/payout: el número de operación de la transferencia al CBU/CVU
```

### Modelo de datos

| Colección | Qué guarda | Índices |
|-----------|------------|---------|
| `users` | `email`, `name`, `role` (`user`\|`admin`), `cbu` (el «iban» del enunciado, ver decisión 6) | `email` único |
| `magic_links` | `email`, el hash del token, `expiresAt`, `used` | hash único; TTL sobre `expiresAt` |
| `lotteries` | `name`, `closesAt`, `ticketPriceCents`, `prizeCents`, `totalNumbers`, `status` (`open`\|`closed`\|`drawn`), `winnerNumber`, `winnerId`, `seedHash` y `seed` del sorteo verificable, `payout` | `status` + `closesAt` |
| `tickets` | `lotteryId`, `userId`, `number`, `paidAt`, `stripeSessionId` | **`lotteryId` + `number` único**; `stripeSessionId` único |
| `payments` | cada intento de compra: número, importe, sesión de Stripe, `status` (`pending`\|`paid`\|`refunded`\|`expired`), motivo de la devolución | `stripeSessionId` único |
| `outbox` | los mails de la demo (se borran solos a los 3 días) | TTL |

### Las pantallas

| Ruta | Quién | Qué hay |
|------|-------|---------|
| `/` | todos | el último número sorteado, las loterías en venta y por sortear, los últimos resultados |
| `/loterias/[id]` | todos | premio, cuánto falta para el cierre, la grilla de números (comprar), el resultado y la verificación del sorteo |
| `/checkout/exito` | jugador | cómo terminó el pago: el boleto, o la devolución y por qué |
| `/mis-boletos` | jugador | sus compras: en juego, ganó (y si ya se transfirió), no salió, devuelto |
| `/perfil` | jugador | nombre del titular y CBU/CVU, validado mientras se escribe |
| `/admin` | admin | todas las loterías con lo recaudado, y el formulario para crear una |
| `/admin/loterias/[id]` | admin | quién compró cada número, sortear y registrar la transferencia del premio |

## Cómo ejecutar

Necesitás Node.js 22, Docker (para MongoDB y MailHog) y una cuenta de
Stripe.

1. **Stripe en modo de prueba.** En [dashboard.stripe.com](https://dashboard.stripe.com)
   se trabaja en un *sandbox*, que funciona con la cuenta sin activar. En
   *Desarrolladores → Claves de API*, copiá la **clave secreta** (`sk_test_…`).
2. **MongoDB y MailHog** en Docker: `docker compose up -d` (si ya los tenés
   andando por otro proyecto, no hace falta).
3. **`.env.local`** a partir de [`.env.example`](.env.example):

   ```env
   MONGODB_URI=mongodb://localhost:27017
   MONGODB_DB=lottery
   ADMIN_EMAILS=admin@bolilla.test
   STRIPE_SECRET_KEY=sk_test_...
   STRIPE_WEBHOOK_SECRET=whsec_...
   MAILHOG_HOST=localhost
   MAILHOG_PORT=1025
   ```

   Si tu Mongo pide usuario y clave, poné la cadena completa en `MONGODB_URI`.
   `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` no hace falta: el pago se abre con una
   redirección del servidor a Stripe Checkout, sin Stripe.js.
4. **Webhooks en local** con la [Stripe CLI](https://docs.stripe.com/stripe-cli):

   ```bash
   stripe listen --forward-to localhost:3000/api/stripe/webhook
   ```

   Imprime un `whsec_…`: ponelo en `STRIPE_WEBHOOK_SECRET`. Sin la CLI, la
   compra se confirma igual desde la página de éxito (decisión 8).
5. Instalar, sembrar y arrancar:

   ```bash
   npm install
   npm run seed
   npm run dev
   ```

6. Entrar en http://localhost:3000 con **`admin@bolilla.test`** (o con
   `ana@bolilla.test`) y abrir el enlace desde MailHog (http://localhost:8025).
   Para pagar, la tarjeta argentina `4000 0003 2000 0021`. La conocida
   `4242 4242 4242 4242` es de Estados Unidos: cobrando en pesos, Stripe puede
   marcarla como de riesgo y rechazarla (nos pasó en Ecommerce).

El seed crea:

- el admin y dos jugadores con su CBU/CVU (inventados, con los dígitos
  verificadores bien);
- **Lotería de Navidad** (100 números, sorteo en una semana) y **Bolilla
  Express** (50 números, sorteo en 3 horas), en venta y con boletos vendidos;
- **Rifa del Club**, con la venta cerrada y **lista para sortear**;
- **Lotería de Primavera**, ya sorteada y con el premio transferido.

Los boletos de ejemplo se cargan como pagos ya confirmados, sin pasar por
Stripe. Se puede correr las veces que haga falta: rehace solo esas cuatro
loterías.

### Scripts

| Comando | Qué hace |
|---------|----------|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` / `npm start` | Compilar y servir en producción (pide `JWT_SECRET`) |
| `npm test` / `npm run test:coverage` | Tests (con cobertura) |
| `npm run lint` / `npm run typecheck` | ESLint y TypeScript |
| `npm run seed` | Datos de ejemplo |

## Despliegue

La demo va en **Render** (plan gratuito), con la base en **MongoDB Atlas** y
Stripe en modo de prueba. La configuración está en [`render.yaml`](render.yaml).

| Pieza | Servicio | Plan |
|-------|----------|------|
| App Next.js | Render, servicio web (Virginia) | Free |
| Base de datos | MongoDB Atlas, AWS N. Virginia | Free (M0) |
| Pagos | Stripe, sandbox | Sin costo |
| Correo | Bandeja de demo en la propia base (`MAIL_TRANSPORT=outbox`) | Sin costo |

1. **Base.** El clúster de Atlas de otros proyectos sirve: esta app usa la
   base `lottery`.
2. **Código en GitHub**, porque Render no se conecta al GitLab de la academia.
3. **Servicio.** En Render, *New → Blueprint* con ese repositorio. Render
   inventa `JWT_SECRET` y pide `MONGODB_URI`, `STRIPE_SECRET_KEY` y
   `STRIPE_WEBHOOK_SECRET` (este último se puede dejar con cualquier valor y
   cambiarlo en el paso siguiente). `ADMIN_EMAILS=admin@demo.test` ya viene
   en el `render.yaml`.
4. **Webhook.** En Stripe, *Desarrolladores → Webhooks → Agregar destino*:
   la URL `https://<servicio>.onrender.com/api/stripe/webhook` y los eventos
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed` y `checkout.session.expired`.
   Su secreto de firma (`whsec_…`) va en `STRIPE_WEBHOOK_SECRET` en Render.
5. **Datos de ejemplo**, desde tu máquina. La cadena de Atlas se pide sin
   mostrarla:

   ```bash
   read -rs -p "Cadena de Atlas: " ATLAS; echo
   MONGODB_URI="$ATLAS" SEED_ADMIN_EMAIL=admin@demo.test ADMIN_EMAILS=admin@demo.test npm run seed; unset ATLAS
   ```

Comprobado en la versión publicada:

- ingreso con el enlace de la bandeja de demo;
- compra de un número con la tarjeta de prueba en Stripe Checkout, con el
  boleto confirmado y su mail en la bandeja.

Un error que apareció recién en la demo: a veces Stripe rechazaba el pago
(«No pudimos iniciar el pago en Stripe»). La sesión se pedía con un
vencimiento de 30 minutos justos, el mínimo de Stripe, y con la demora del
pedido a veces llegaba con 29:59. Ahora vence a los 31 minutos.

Un tropiezo del despliegue, por si le pasa a otro: el secreto del webhook
(`whsec_…`) quedó cargado en `STRIPE_SECRET_KEY`, y Stripe rechazaba el pago
con «Invalid API Key». En el registro de Render se ve el motivo exacto: la
clave secreta empieza con `sk_test_` y el secreto del webhook con `whsec_`.

Lo que implica el plan gratuito:

- **Render duerme a los 15 minutos sin visitas** (la primera visita tarda
  unos 50 segundos). Si duerme cuando Stripe manda el webhook, Stripe
  reintenta; y la página de éxito confirma el pago igual.
- **Atlas pausa el clúster tras 30 días sin conexiones.**

## Tests y cobertura

```
npm test                 # 70 tests
npm run test:coverage    # con el informe en coverage/
```

| Archivo | Qué prueba |
|---------|------------|
| `payments.test.ts` | **La compra y el sorteo de punta a punta**, con la base en memoria (con sus índices únicos), Stripe de prueba y el correo anotado: el boleto existe solo con el pago confirmado; un pago abandonado no bloquea el número; **dos pagos del mismo número a la vez dejan un boleto y una devolución**; el webhook y la página de éxito juntos crean un solo boleto; la regla de los 10 minutos; sorteo solo a la hora, una vez, entre los vendidos y verificable; pagos demorados al sortear; pago tardío devuelto; transferencia del premio; el CBU completo solo para el admin y el ganador |
| `lottery.test.ts` | Cierre de la venta al milisegundo, estados por la hora, números válidos y «Elegime uno»; el sorteo (determinista, independiente del orden, reparto parejo en 4000 sorteos); CBU/CVU con los ejemplos publicados por bancos; dinero en centavos |
| `stripe.test.ts` | El webhook rechaza firmas ausentes o falsas (firmadas con la librería oficial), confirma solo pagos cobrados y responde 500 para que Stripe reintente; la sesión en pesos con el precio de la base |
| `validation.test.ts` | Lotería (fechas, importes, cantidad de números), perfil (CBU/CVU) y transferencia |
| `auth.test.ts` | Roles por `ADMIN_EMAILS`, JWT con rol (uno inventado no vale), `proxy.ts` por rol, redirección segura después de entrar |
| `mail.test.ts` | SMTP y bandeja de demo |

El pipeline (`.gitlab-ci.yml`) corre lint, tipos y tests con cobertura, y
publica el informe en GitLab. La cobertura es **98,8 % de líneas** y 89 % de
ramas, sobre la lógica, `lib/store/` y el webhook.

Además se probó todo en el navegador, con la base, el correo y **Stripe
simulados** (un servidor local que habla la API de Stripe con el SDK oficial
y manda el webhook firmado):

- **Jugadora nueva:** elige el 50 sin sesión, entra, el enlace la devuelve a
  la lotería con el 50 elegido; carga un CBU con un dígito mal (aviso) y
  después uno bueno; paga en Stripe y ve «¡El número 50 es tuyo!»; le llega
  el boleto por mail.
- **Carrera:** dos jugadoras pagan el 60 a la vez: un boleto, una devolución
  automática con la clave de idempotencia, y la devolución aparece en
  «Mis boletos» de quien perdió.
- **Sin webhook:** pagando sin que llegue el webhook, la página de éxito
  confirma el boleto.
- **Permisos:** sin sesión, comprar da 401; un jugador que intenta sortear,
  ver los compradores o crear una lotería recibe 403, y `/admin` lo devuelve
  a sus boletos; el admin no puede comprar; un webhook sin firma da 400; la
  semilla no aparece en la API antes del sorteo.
- **Regla de los 10 minutos:** con el sorteo a 9 minutos, comprar da 409
  («La venta cerró a las 17:33…»).
- **Admin:** crea una lotería; sortea la Rifa del Club (mail al ganador y al
  resto), registra la transferencia; en la página pública «Comprobar en mi
  navegador» da ✓ en la semilla y en el ganador, y el CBU se ve enmascarado.
- **En el celular** no hay desborde horizontal.

## Decisiones de diseño

### 1. El boleto existe solo cuando Stripe confirma el pago

**Contexto.** El enunciado lo pide: un pago abandonado no debe bloquear
números.

**Decisión.** Elegir un número no reserva nada. Al comprar se crea un
documento en `payments` (pendiente) y la sesión de Checkout; el **boleto**
se inserta en `tickets` cuando llega el pago confirmado. Se guarda cada
intento en `payments` (y no solo los boletos) para poder mostrar «Pago en
proceso» y «Devuelto», y para cerrar los pendientes al sortear.

**Consecuencias.** Dos personas pueden pagar el mismo número (decisión 2).
Stripe exige que una sesión dure **al menos 30 minutos**, así que un pago
empezado 11 minutos antes del sorteo podría completarse después: lo resuelve
la decisión 3.

### 2. Índice único y devolución automática

**Contexto.** Dos usuarios no pueden tener el mismo número, aunque paguen a
la vez.

**Decisión.** Un **índice único compuesto `lotteryId` + `number`** en
`tickets`: la base acepta el primer insert y rechaza el segundo con el error
11000, sin importar en qué orden lleguen. Al que pierde **se le devuelve el
pago solo** con `refunds.create`, con una **clave de idempotencia** por
sesión: si el webhook y la página de éxito procesan el mismo pago, Stripe
devuelve una sola vez. Si Stripe falla al devolver, el webhook responde 500
y Stripe reintenta.

**Consecuencias.** No hay bloqueos ni transacciones: lo garantiza la base.
Lo prueba un test que confirma los dos pagos en paralelo, y la simulación.

### 3. La regla de los 10 minutos, en el servidor, y el cierre de los pendientes

**Contexto.** La venta cierra 10 minutos antes del sorteo.

**Decisión.** `canSell` compara `closesAt − 10 min` con la hora del
**servidor** al crear la sesión de pago; el contador de la página es solo
informativo. El estado `closed` se escribe en la base cuando alguien la
mira (sin un proceso programado: la regla ya la aplica `canSell`). **Al
sortear**, primero se resuelven los pagos pendientes: si en Stripe ya están
pagados, entran; si no, se vencen en Stripe (`sessions.expire`) y ya nadie
puede pagarlos. Un pago que igual se confirme con la lotería sorteada se
devuelve.

**Consecuencias.** Ningún boleto puede entrar después del sorteo, y nadie
paga por un número que no juega.

### 4. Sorteo verificable (compromiso y revelación)

**Contexto.** «El sorteo elige un número entre los vendidos»: ¿cómo sabe el
jugador que no se eligió a dedo?

**Decisión.** Al crear la lotería se genera una **semilla secreta** de 256
bits y se publica su **SHA-256**. Al sortear, el ganador es
`vendidos[SHA-256(semilla:id:vendidos en orden) mod cantidad]`, y se publica
la semilla. La página de la lotería rehace la cuenta **en el navegador** con
Web Crypto. Con a lo sumo 1000 números, el sesgo del módulo es del orden de
1000 / 2²⁵⁶: ninguno en la práctica (un test sortea 4000 veces y reparte
parejo).

**Consecuencias.** La semilla no se puede cambiar después de publicar la
huella. Lo que **no** cubre: el admin conoce la semilla, así que podría
comprar un último número con otra cuenta para inclinar el resultado (por eso
el admin no puede comprar, pero otra cuenta sí). La mejora sería mezclar la
semilla con un valor público que nadie conoce de antemano, como un
[faro de aleatoriedad](https://drand.love) del momento del sorteo.

### 5. Dinero en centavos, en pesos

**Contexto.** El enunciado pide céntimos; en Argentina, centavos.

**Decisión.** `ticketPriceCents` y `prizeCents` son enteros. El formulario
recibe pesos con formato argentino («5.000», «1.250,50») y se convierten con
texto, no con `parseFloat` (19,99 × 100 da 1998,9999…). Stripe cobra en ARS,
que también trabaja en centavos.

### 6. CBU/CVU en lugar de IBAN

**Contexto.** El enunciado pide un IBAN para transferir el premio. En
Argentina no se usa: las transferencias van a un **CBU** (bancos) o un
**CVU** (billeteras virtuales).

**Decisión.** El perfil pide un CBU o CVU de 22 dígitos y valida sus **dos
dígitos verificadores** (pesos 7-1-3-9 y 3-9-7-1), como los bancos. Se probó
con CBU de ejemplo publicados por bancos. El campo se llama `cbu` en `users`,
con un comentario que lo relaciona con el `iban` del enunciado. Para jugar
hace falta tenerlo cargado: si no, el ganador no podría cobrar.

**Consecuencias.** Un error de tipeo no llega al banco. En el público solo se
muestran los últimos 5 dígitos; completo, solo para el admin y el ganador.

### 7. Roles por variable de entorno

**Decisión.** `ADMIN_EMAILS`, una lista separada por comas; los demás son
jugadores. El rol se recalcula en cada ingreso y se vuelve a leer de la base
en cada petición. `proxy.ts` manda a cada rol a su zona, y las rutas de la
API comprueban el rol (`requireAdmin`).

### 8. Webhook firmado, con la página de éxito como respaldo

**Contexto.** El webhook es la forma fiable de saber que se cobró, pero en
local sin la CLI no llega, y en Render puede llegar con el servicio dormido.

**Decisión.** El webhook verifica la **firma** con `STRIPE_WEBHOOK_SECRET`
sobre el cuerpo exacto. Además, la página de éxito pregunta el estado de la
sesión **a Stripe** (no cree en la URL) y confirma si está pagada. Los dos
caminos usan `confirmPayment`, y el índice único sobre `stripeSessionId`
hace que solo uno cree el boleto.

### 9. Ingreso con enlace mágico de un solo uso, con botón

**Decisión.** Se guarda solo el **hash** del enlace en `magic_links`; vence a
los **15 minutos** y sirve **una vez** (`used`, con un update atómico). El
enlace abre una página con un botón «Entrar», porque los antivirus de correo
abren los enlaces y lo gastarían. Hay un límite de **3 enlaces cada 10
minutos** por email. Después de entrar, vuelve a la página de donde vino
(por ejemplo, la lotería con el número elegido), solo si es de la app.

### 10. Correo en la demo: una bandeja en la base

**Contexto.** Render gratis bloquea los puertos SMTP.

**Decisión.** Con `MAIL_TRANSPORT=outbox`, los mails se guardan en MongoDB y
se ven en `/bandeja`. En local, Nodemailer manda a MailHog.

## Uso de IA

El proyecto se desarrolló con Claude como asistente de programación. Antes
de escribir código decidí:

- el estilo argentino: pesos, y CBU/CVU en lugar de IBAN;
- los extras: sorteo verificable, devolución automática, avisos por mail y
  registro de la transferencia del premio;
- la grilla de números con «Elegime uno»;
- los admins por variable de entorno, y publicar como los proyectos
  anteriores.

Lo que se revisó y cambió sobre lo generado:

- **El algoritmo del CBU se verificó** con CBU de ejemplo publicados por
  bancos antes de usarlo, y los CBU del seed se calcularon para que pasen.
- **La simulación encontró un error:** después de entrar, la cabecera y el
  botón de comprar seguían como «sin sesión», porque el layout raíz no se
  vuelve a pedir al navegar. Se agregó `router.refresh()` al entrar.
- **Un error que solo apareció en la demo:** la sesión de pago se pedía con
  un vencimiento de 30 minutos justos, el mínimo de Stripe, y a veces llegaba
  con 29:59 y se rechazaba. El simulador de Stripe no controlaba ese mínimo;
  el Stripe real sí. Ahora vence a los 31 minutos, y un test lo controla.
- **La simulación encontró otro:** la página de una lotería leía la hora
  antes que los datos del pedido, y Next.js 16 lo marcaba como error al
  prerenderizar. Se agregó `connection()` al principio.
- **Los pagos a medias al sortear:** como Stripe no deja que una sesión dure
  menos de 30 minutos, se revisó qué pasa con un pago que se completa justo
  al sortear, y quedó un test para ese caso (decisión 3).
- **Se probó la carrera de verdad:** dos pagos del mismo número confirmados
  en paralelo, en los tests y en la simulación.
- **El límite del sorteo verificable** (el admin conoce la semilla) quedó
  escrito en la decisión 4 en lugar de presentarlo como infalible.
- **La lotería es inventada** y todas las páginas dicen que es un sitio de
  práctica con pagos de prueba.

## Estructura

```
app/
  page.tsx                          portada: último número, en venta, por sortear, resultados
  loterias/[id]/                    detalle, grilla y verificación del sorteo
  checkout/exito/                   el resultado del pago
  mis-boletos/, perfil/             el lado del jugador
  admin/                            loterías, crear, sortear y pagar el premio
  login/, auth/verify/, bandeja/    ingreso con enlace mágico y bandeja de demo
  api/                              auth, lotteries (+ checkout, draw, payout, tickets), tickets/mine, profile, checkout/verify, stripe/webhook, outbox
components/                         grilla, bolilla, boleto, verificación, formularios…
lib/
  lottery.ts                        reglas: cierre de la venta, estados, números (también en el navegador)
  draw.ts                           el sorteo verificable
  cbu.ts, money.ts                  CBU/CVU y pesos en centavos
  stripe.ts                         la sesión de Checkout
  store/                            MongoDB: loterías, pagos y boletos, perfil, avisos por mail
  db.ts                             el cliente único, las colecciones y los índices
  auth.ts, jwt.ts, roles.ts         sesión con rol
  context/GlobalContext.tsx         el usuario y su rol para el navegador
proxy.ts                            /mis-boletos y /perfil para jugadores; /admin para el admin
scripts/seed.ts                     datos de ejemplo
tests/                              unidad e integración (helpers/memory-db.ts: la base en memoria)
```
