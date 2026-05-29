# Sistema de Votación — Conjunto Residencial

Aplicación web para realizar votaciones en una asamblea de propietarios, con **voto ponderado por coeficiente de copropiedad**. Cada apartamento recibe un **código único de 5 dígitos** y solo puede votar **una vez por pregunta**.

- **Panel de votación** (residentes): ingresan su código → ven su apartamento y nombre → confirman → responden la pregunta.
- **Panel de administrador** (protegido con el código **9706**): genera y consulta códigos, ve quién votó y a qué hora, crea preguntas, abre/cierra votaciones, muestra resultados y exporta todo a CSV (Excel).

Construida con Node.js + Express. **No requiere base de datos externa ni compilación** (la información se guarda en un archivo `data/db.json`).

---

## 1. Probar en tu computador (local)

Necesitas tener instalado **Node.js 18 o superior** (descárgalo en https://nodejs.org).

```bash
# 1. Entra a la carpeta del proyecto
cd votacion-conjunto

# 2. Instala las dependencias (solo la primera vez)
npm install

# 3. Inicia el servidor
npm start
```

Verás en la terminal las direcciones:

- Votación: **http://localhost:3000/**
- Administrador: **http://localhost:3000/admin** (código: `9706`)

> Para que los residentes voten desde sus celulares estando en la misma red Wi-Fi, comparte la dirección `http://LA-IP-DE-TU-PC:3000` (por ejemplo `http://192.168.1.20:3000`).

---

## 2. Ponerlo en línea (los residentes votan desde el celular)

Como cada residente vota desde **su propio celular** (con datos móviles o redes distintas) y tú administras desde un **computador**, la app debe estar accesible por **internet**. Tienes dos caminos.

### ✅ Opción recomendada para tu caso — Tu computador + túnel de Cloudflare (gratis y seguro)

Tú ya vas a estar frente al computador como administrador, así que esta es la opción más confiable: **los datos quedan guardados en tu disco** (no se pierden) y los celulares entran por internet a una dirección pública temporal. Es **gratis** y no requiere crear cuentas.

1. Inicia la app en tu computador (sección 1): `npm start`.
2. Descarga **cloudflared** (la herramienta de túnel de Cloudflare):
   - **Windows / Mac / Linux:** https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
   - En Mac con Homebrew: `brew install cloudflared`
3. En **otra** ventana de terminal, ejecuta:
   ```bash
   cloudflared tunnel --url http://localhost:3000
   ```
4. Te dará una dirección pública tipo `https://algo-aleatorio.trycloudflare.com`.
   Comparte **esa** dirección con los residentes (¡ideal para un código QR!). El panel de administrador es esa misma dirección + `/admin`.
5. Mantén el computador encendido y con internet durante la votación. Al terminar, cierras la terminal y el enlace deja de existir.

> Ventaja: aunque se corte el internet un momento, los votos están a salvo en `data/db.json` en tu computador.

### Opción alternativa — Render (en línea 24/7)

> GitHub Pages **no sirve** para esta app porque necesita un servidor (no es solo HTML).

**Paso A — Subir a GitHub:**
```bash
cd votacion-conjunto
git init
git add .
git commit -m "Sistema de votación"
git branch -M main
git remote add origin https://github.com/TU-USUARIO/TU-REPO.git
git push -u origin main
```

**Paso B — Desplegar en Render:**
1. Entra a https://render.com (puedes usar tu cuenta de GitHub).
2. **New → Web Service** y conecta tu repositorio. Render lee el `render.yaml` automáticamente.
3. En unos minutos tendrás una dirección pública `https://tu-votacion.onrender.com` (el admin en `/admin`).

> ⚠️ **Sobre el plan gratuito de Render:** se **apaga tras ~15 min sin uso** (la primera visita después tarda unos segundos en "despertar") y, al reiniciarse, **borra los votos** porque el plan free no permite disco persistente. Si usas Render para la votación real:
> - **Exporta los votos con frecuencia** desde el panel, **o**
> - Sube al plan **Starter (USD 7/mes)** y agrega un disco persistente (instrucciones dentro de `render.yaml`). Puedes cancelarlo al terminar la asamblea.
>
> Para una votación oficial sin riesgo de perder datos, la **opción recomendada (tu computador + túnel)** es la más segura.

---

## 3. Cambiar el código de administrador

Por defecto es **9706**. Para cambiarlo, define la variable de entorno `ADMIN_CODE`:

- **Local:** `ADMIN_CODE=1234 npm start`
- **Render:** en *Settings → Environment*, edita la variable `ADMIN_CODE`.

---

## 4. Cómo usarlo el día de la asamblea (recomendado)

1. Entra al panel de administrador (`/admin`, código `9706`).
2. En la pestaña **Códigos**, presiona **Generar códigos**. Luego **Exportar CSV** y entrega a cada apartamento su código de 5 dígitos.
3. En **Preguntas**, crea la primera pregunta con sus opciones (ej. *Sí / No / Abstención*) — queda abierta automáticamente.
4. Comparte el enlace de votación con los residentes.
5. En **Resultados** ves en tiempo real el avance: cuántos votaron, cuántos faltan y el **% de participación por coeficiente** (lo presiona **Actualizar** para refrescar).
6. Cuando termine cada pregunta, presiona **Cerrar votación** para congelar el resultado.
7. Puedes **agregar más preguntas** en cualquier momento: el mismo código de cada apartamento sigue siendo válido para responder las preguntas que aún tenga pendientes.
8. Al final, **Exportar votos** para tener el acta con apartamento, propietario, coeficiente, opción y hora.

---

## Notas

- **Voto ponderado:** los resultados muestran tanto el número de apartamentos como la suma de coeficientes (que en este conjunto suma 100 %), que es lo que define las decisiones en propiedad horizontal.
- **Un voto por apartamento y por pregunta:** el sistema bloquea automáticamente el segundo intento.
- **Lista de apartamentos:** está en `data/apartments.json` (200 apartamentos cargados desde tu archivo). Si necesitas modificar nombres o coeficientes, edita ese archivo.
- **Respaldos:** el estado vive en `data/db.json`. Puedes copiar ese archivo como respaldo en cualquier momento.

---

## Estructura del proyecto

```
votacion-conjunto/
├── server.js              Servidor y API (Express)
├── lib/store.js           Guardado de datos (archivo JSON)
├── data/apartments.json   Los 200 apartamentos (nombre + coeficiente)
├── public/
│   ├── index.html / app.js   Panel de votación
│   ├── admin.html / admin.js  Panel de administrador
│   └── style.css
├── render.yaml            Configuración para desplegar en Render
├── package.json
└── README.md
```
