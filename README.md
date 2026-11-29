# Kodo

> *Sí, configurar Kodo te va a tomar unos 5 minutos la primera vez. Pero seamos honestos: pierdes más tiempo cada semana abriendo Gmail, esperando el correo, copiando el numerito y volviendo a la pestaña… solo para descubrir que ya expiró. Inviertes más tiempo no configurándolo que usándolo.* 😄

**Kodo** es una extensión ligera y privada para navegadores (Chrome, Brave, Edge y Arc) que detecta automáticamente los códigos de verificación que llegan a tu Gmail y te permite pegarlos o copiarlos con un solo clic, sin cambiar de pestaña ni abrir tu correo.

---

## ¿Para qué sirve?

Cada vez que inicias sesión en un banco, una red social o una herramienta de trabajo, tienes que abrir Gmail, esperar el correo, copiar el número de 4 a 8 dígitos, volver a la página y pegarlo.

**Kodo ahorra todo ese proceso:**

1. Detecta el código más reciente apenas llega a tu bandeja de entrada (incluso con Gmail cerrado).
2. Muestra un indicador verde en el icono de **Kodo** y una tarjeta discreta en la esquina de tu pantalla.
3. Con un clic en **Pegar** (o **Copiar**), rellena el formulario automáticamente —tanto campos normales como cuadritos individuales— y elimina el código al instante.

---

## Seguridad y Privacidad

Kodo está diseñado desde cero para que **tus correos y tus códigos nunca salgan de tu computadora**:

* **Sin servidores externos:** No existe ningún servidor intermedio, ni base de datos, ni analíticas. La extensión se conecta directamente desde tu navegador a tu propia cuenta de Google.
* **Permiso de solo lectura:** Al conectar tu Gmail, Kodo únicamente solicita permiso para *leer* mensajes recientes y encontrar el código. **Nunca** puede enviar correos, borrar mensajes ni modificar tu cuenta.
* **Los códigos no se guardan en el disco:** Cada código vive de forma temporal mientras lo usas y se elimina automáticamente en cuanto lo pegas, lo copias, lo borras o pasan 3 minutos.
* **Protegido contra las páginas que visitas:** El botón flotante en pantalla está completamente aislado, de modo que ningún sitio web puede leer el código antes de que tú decidas hacer clic en **Pegar**.
* **Tú tienes el control:** Puedes pausar Kodo de forma general, pausarlo solo en sitios específicos (por ejemplo, tu banco) o cerrar tu sesión de Google cuando quieras.
* **Tus credenciales son solo tuyas:** Este repositorio no incluye llaves privadas ni cuentas preconfiguradas; cada persona conecta su propia llave gratuita de Google en su computadora.

---

## ¿Qué incluye el proyecto?

* **Detección inteligente de códigos:** Reconoce códigos de 4 a 8 dígitos (incluyendo formatos como `123-456`, `123 456` o `G-123456` de Google) e ignora falsos positivos como años, precios, fechas, horas, teléfonos o números de pedido.
* **Dos modos de funcionamiento:** Funciona conectando tu Gmail en segundo plano (sin tener Gmail abierto) y también cuenta con lectura directa si prefieres usarlo solo con la pestaña de Gmail abierta.
* **Rellenado compatible con sitios modernos:** Soporta formularios hechos con React, Vue y Angular, así como cajas individuales de un dígito.
* **Diseño minimalista adaptable:** Interfaz limpia que cambia automáticamente entre modo claro y modo oscuro según el tema de tu sistema.
* **Pruebas automatizadas:** Incluye 45 pruebas (unitarias, integración y seguridad) que verifican el extractor de códigos, la expiración automática, el bloqueo de dominios, el enmascaramiento de códigos y el aislamiento en memoria.

---

## Instalación rápida

### Requisitos previos
* Tener instalado [Node.js](https://nodejs.org/) (versión 18 o superior).
* Un navegador basado en Chromium (**Google Chrome**, **Brave**, **Microsoft Edge** o **Arc**).

### 1. Descargar e instalar dependencias

```bash
git clone <URL_DE_TU_REPOSITORIO>
cd auto-codigo-local
npm install
```

### 2. Compilar la extensión

```bash
npm run build
```

Esto generará la carpeta lista para usar en `.output/chrome-mv3`.

### 3. Cargar Kodo en tu navegador

1. Abre la página de extensiones de tu navegador:
   * Chrome: `chrome://extensions`
   * Brave: `brave://extensions`
   * Edge: `edge://extensions`
2. Activa el **Modo de desarrollador** (esquina superior derecha).
3. Haz clic en **Cargar extensión sin empaquetar** (*Load unpacked*).
4. Selecciona la carpeta:
   ```text
   .output/chrome-mv3
   ```
5. Copia el **ID** de 32 letras que aparece debajo de **Kodo** (lo necesitarás en el siguiente paso para conectar Gmail).

---

## Cómo conectar tu cuenta de Google (para usar Kodo sin abrir Gmail)

Para que Kodo pueda leer tus códigos directamente desde tu bandeja sin tener Gmail abierto, debes crear una llave gratuita y personal en Google Cloud (toma unos 3 minutos):

### Paso 1: Crear un proyecto y activar Gmail API
1. Entra a [Google Cloud Console](https://console.cloud.google.com/).
2. Crea un proyecto nuevo (por ejemplo, `Kodo`).
3. En el menú izquierdo, ve a **APIs y servicios → Biblioteca**.
4. Busca **Gmail API** y haz clic en **Habilitar**.

### Paso 2: Configurar la pantalla de acceso (modo privado)
1. Ve a **Google Auth Platform → Público** (o *Pantalla de consentimiento de OAuth*).
2. Si usas una cuenta personal `@gmail.com`, elige **Externo** y guarda.
   * *Nota:* Mientras el estado sea **Prueba**, tu app sigue siendo privada; nadie más podrá usarla.
3. En la sección **Usuarios de prueba**, haz clic en **+ Add users**, agrega tu correo de Gmail y guarda.

### Paso 3: Crear tu ID de cliente (Aplicación web)
1. En el menú izquierdo, ve a **Google Auth Platform → Clientes** y haz clic en **+ Crear cliente**.
2. En **Tipo de aplicación**, selecciona **Aplicación web**.
3. En **URI de redireccionamiento autorizados**, haz clic en **+ Agregar URI** y pega lo siguiente reemplazando `<TU_ID>` por el ID de 32 letras que copiaste en tu navegador:
   ```text
   https://<TU_ID>.chromiumapp.org/
   ```
   *(Si usas Kodo en más de un navegador, como Chrome y Brave, puedes agregar ambos URIs en esta misma lista).*
4. Haz clic en **Crear** y copia el **ID de cliente** (termina en `.apps.googleusercontent.com`).
   * *Nota:* No necesitas copiar ni usar el "Secreto del cliente".

### Paso 4: Guardar tu ID en `.env` y recompilar
1. En la raíz del proyecto, crea un archivo llamado `.env` (puedes copiar [.env.example](.env.example)) con el siguiente contenido:
   ```env
   WXT_GOOGLE_CLIENT_ID=tu-id-de-cliente.apps.googleusercontent.com
   ```
2. Vuelve a compilar la extensión:
   ```bash
   npm run build
   ```
3. Regresa a `chrome://extensions` (o `brave://extensions`) y presiona el botón de **recargar (↻)** en **Kodo**.
4. Abre el icono de **Kodo** arriba a la derecha, haz clic en **Conectar** e inicia sesión con tu cuenta de Google.
   * *Si Google muestra el aviso "Google no ha verificado esta app", haz clic en **Configuración avanzada → Ir a Kodo (no seguro)**. Esto es completamente normal porque es tu propia app personal en modo prueba.*

---

## Comandos útiles

| Comando | Qué hace |
| :--- | :--- |
| `npm run dev` | Ejecuta la extensión en modo desarrollo con recarga automática. |
| `npm run build` | Compila la versión de producción en `.output/chrome-mv3`. |
| `npm test` | Ejecuta las 45 pruebas automatizadas (incluyendo la suite de seguridad). |
| `npm run lint` | Verifica formato y calidad del código. |
| `npm run typecheck` | Comprueba los tipos de TypeScript. |

---

## Nota antes de publicar o contribuir

El archivo `.gitignore` ya protege automáticamente `.env`, `.env.*`, `client_secret_*.json` y `.output/` para evitar subir credenciales o archivos generados por accidente. **Nunca compartas tus archivos `client_secret_*.json` ni tu `.env`.**
