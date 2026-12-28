# gastos-scraper

Scraper diario de consumos de tarjeta (Santander, Galicia) → estima el próximo resumen → lo escribe en Firestore (`users/{uid}/data/cards`) para que lo muestre la app.

Corre en tu Mac con Playwright. **Todos los comandos se corren en tu propia terminal**, no a través de Claude.

## Privacidad

| Qué | Dónde | Quién lo ve |
| --- | --- | --- |
| Credenciales del banco | Llavero de macOS (`gastos-scraper.<banco>`) | Solo el script, al correr |
| Perfil del navegador (cookies) | `~/.gastos-scraper/profiles/` | Nadie más |
| Clave de Firebase (service account) | `~/.gastos-scraper/service-account.json` | Nadie más |
| Capturas de `discover` | `scraper/.discover/` (gitignored) | Enmascaradas: estructura + labels, sin montos/fechas/nombres/comercios |
| Log diario | `~/.gastos-scraper/logs/scrape.log` | Solo cantidades y errores |

## Setup (una vez)

```bash
cd scraper && npm install && npx playwright install chromium
```

1. **Clave de Firebase**: Firebase console → ⚙️ Project settings → Service accounts → *Generate new private key*. Guardala como `~/.gastos-scraper/service-account.json` y `chmod 600`. Da acceso total al proyecto: no la subas a ningún lado.
2. **Config + credenciales**: `npm run setup`. Te pide tu uid de Firebase (Authentication → Users) y, por cada banco, los datos de login con prompts ocultos de macOS.

## Discover (para escribir los selectores)

```bash
npm run discover santander
```

Se abre una ventana. Enter antes de escribir nada (captura del login), logueate **a mano**, navegá a consumos pendientes, cuotas y último resumen, Enter en cada pantalla, `q` para salir. Revisá `scraper/.discover/` si querés y pasáselo a Claude. Repetir con `galicia`.

## Correr

```bash
npm run scrape -- --force --show --bank=galicia   # una corrida a mano (montos solo en tu terminal)
npm run scrape -- --force --bank=santander --since=2026-12-15   # relee movimientos de cuenta desde ese día (tapa un hueco)
npm run launchd:install                           # automático + botones de la app
```

`launchd:install` instala dos agentes:

- `com.gastos.scraper`: al iniciar sesión, a las 07:00 y cada hora; como mucho una corrida OK por día calendario por banco. Si la Mac dormía, corre al despertar. Log: `~/.gastos-scraper/logs/scrape.log`.
- `com.gastos.scraper-watch`: siempre activo; escucha `users/{uid}/data/scrapeRequests`, que escribe el botón "Actualizar" de la app, y corre ese banco en el momento (mínimo 6 min entre corridas del mismo banco). Log: `watch.log`.

Modo de navegador: primero sin ventana; si el banco lo rechaza (Santander), reintenta con una ventana real minimizada al Dock y recuerda ese modo. Cada corrida cierra sesión al final para no bloquear el próximo login.

Si algo falla, el error dice el paso y queda una captura enmascarada en `~/.gastos-scraper/logs/fail-<banco>.txt`.

## Despertar diario (también a batería)

```bash
sudo pmset repeat wakeorpoweron MTWRFSU 07:00:00   # la Mac se despierta 07:00 y launchd corre en ese mismo minuto
```

A batería, macOS vuelve a dormir la Mac ~7 s después de un despertar programado, aunque haya `caffeinate`. Para que la corrida termine, el scraper desactiva el sueño **solo mientras corre** (`pmset disablesleep 1` → `0` al terminar, también si lo cortás; el watcher lo restaura cada 5 min si no hay corrida). Necesita esta regla de sudo, limitada a esos dos comandos exactos:

```bash
echo "$(whoami) ALL=(root) NOPASSWD: /usr/bin/pmset disablesleep 1, /usr/bin/pmset disablesleep 0" | sudo tee /etc/sudoers.d/gastos-scraper >/dev/null && sudo chmod 440 /etc/sudoers.d/gastos-scraper && sudo visudo -c
```

Sacarla: `sudo rm /etc/sudoers.d/gastos-scraper`.

## Desinstalar

- `npm run uninstall`: saca tareas de launchd, despertar diario y permiso de sudo; deja el sueño normal. Credenciales y clave quedan.
- `npm run uninstall -- --all`: además borra credenciales del Llavero, clave de Firebase, perfiles y logs (pide confirmación).

Los datos en Firestore no se tocan. Probar todo: `npm run test:wake` (y después `npm run test:wake -- result`).

## Qué escribe en Firestore (`users/{uid}/data/cards`)

- `<banco>`: la última lectura (tarjetas, consumos del ciclo abierto, estimado, fechas, consumos nuevos).
- `ciclos.<banco>_<últimos4>_<YYYY-MM>`: un registro por tarjeta y **mes de pago** (mes del vencimiento). Mientras el ciclo está abierto se pisa el estimado; cuando el banco publica el resumen cerrado se agrega `final` con el total real. La app crea ese mes si no existe y llena la cuenta del banco.

## Pagos y servicios (Santander)

Después de las tarjetas, lee las facturas pendientes de "Pagos y servicios" (`obtenerPagosPendientes`), sin los resúmenes de tarjeta, y las guarda en `servicios.santander`. La app pone cada una en el mes de su vencimiento, en Banco: actualiza el gasto vinculado (o uno con el nombre de la empresa, o lo crea), respeta un monto editado a mano y marca pagado un débito automático cuando pasa el vencimiento (una sola vez). El vínculo pasa al mes siguiente aunque renombres el gasto.

## Mercado Pago (app Android en el emulador)

La web muestra poco, así que se lee la app desde el emulador de Android Studio (AVD `Pixel_8_Pro_API_35`, configurable con `avd` en config.json): saldo del home, y de la tarjeta de crédito el resumen abierto (total, cierre, vencimiento) con todos sus consumos y cuotas. El login (con 2FA) lo hacés vos una vez en el emulador; el scraper reusa esa sesión, no inicia sesión nunca y solo navega para leer.

Mercado Pago exige bloqueo de pantalla: el scraper dibuja el patrón de Android guardado en el Llavero cuando la app (o Android) lo pide:

```bash
security add-generic-password -U -s gastos-scraper.mercadopago -a patron -w   # puntos 1..9 de la grilla, ej. 1-4-7-8-9
```

Si el emulador no está abierto, arranca sin ventana y lo apaga al terminar.

## Cuentas: saldos, movimientos y conciliación

- Santander: saldos de `obtenerSaldosCuentas` (home); movimientos de la cuenta en pesos por GraphQL (`movements`) desde "Ver movimientos". Pagos y servicios desde el acceso rápido del home.
- Galicia: saldos de "Mis cuentas"; movimientos de `GetMovimientosCuenta` (cuenta en pesos); pagos de `GetPublishedDebtsDataOrdered` (menú "Pagos de servicios").
- Se guardan en `saldos.<banco>` y `movimientosCuenta.<banco>`. La app pone los pesos en el sobrante de Banco del mes siguiente y marca pagados los resúmenes y gastos que coinciden con un débito.

## Cálculo

Estimado = suma de los consumos del ciclo abierto (con cuotas del período, devoluciones y autorizaciones pendientes), ARS y USD por separado; la app pesifica los USD al dólar del mes. Cuando cierra el resumen se usa el total real del banco (Galicia).
