# Programar reels

App para programar reels en Instagram, ver las estadísticas de la cuenta y editar videos con IA. Corre en tu compu, en el navegador (http://127.0.0.1:8765). No necesita servidores ni cuentas en otros servicios: el video va directo de tu compu a Instagram.

| Pantalla | Qué hace |
|---|---|
| **Subir reels** | Arrastrás uno o varios videos. Cada uno tiene vista previa, caption y fecha y hora. Con "Repartir fechas" los distribuís de una sola vez: uno por día, cada 12 horas, etc. Elegís si salen como **Normal** (al perfil) o **Trial** (sólo los ven personas que no te siguen). |
| **Programados** | El calendario con el estado de cada publicación: pendiente, publicando, publicado (con el link) o error (con el motivo). Desde ahí podés publicar algo en el momento o cancelarlo. |
| **Estadísticas** | El perfil, las métricas de 7 y 28 días, los seguidores por día y los últimos reels. Cada reel se compara con tu propia mediana, con una explicación de por qué funcionó o no y un plan de "qué seguir haciendo". |
| **Editar** | Soltás el video sin editar y, como referencia del estilo, videos que te gusten o links de Instagram. Claude Code lo edita y después lo podés programar con un clic. |

## Instalar (Mac)

1. Descargá esta carpeta (en GitHub: botón verde **Code** → **Download ZIP**) y descomprimila donde quieras.
2. Instalá **ffmpeg**, que sirve para validar los videos y editar. Abrí la Terminal y pegá:
   ```
   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
   brew install ffmpeg yt-dlp
   ```
   `yt-dlp` hace falta solamente para bajar las referencias desde links de Instagram.
3. Doble clic en **`Abrir Programar reels.command`**. La primera vez, macOS puede pedir permiso: clic derecho → **Abrir**.
4. La app te pide el **token de Instagram** (ver más abajo). Lo pegás y listo.

En Windows: instalá Python 3 desde python.org y ffmpeg, y hacé doble clic en `abrir-windows.bat`.

### Para que se publique solo

Los reels se publican **mientras la app está abierta y la compu está prendida**. Si la compu estaba apagada a la hora programada, el reel sale apenas abras la app y queda marcado como "salió tarde".

En Mac, hacé doble clic en **`Abrir siempre al prender la Mac.command`** y la app va a quedar corriendo de fondo cada vez que prendas la compu. Para desactivarlo: **`No abrir al prender la Mac.command`**.

## Cómo sacar el token de Instagram

Se hace una sola vez y lleva unos 10 minutos.

1. **Pasá tu cuenta a profesional.** En la app de Instagram: Configuración → *Tipo de cuenta y herramientas* → *Cambiar a cuenta profesional* (empresa o creador). Si ya lo es, saltá este paso.
2. **Creá una app de Meta.** Entrá a [developers.facebook.com/apps](https://developers.facebook.com/apps) con tu cuenta de Facebook y tocá **Crear app**.
   - Caso de uso: **Administrar mensajes y contenido en Instagram**.
   - Nombre: cualquiera, por ejemplo "Programar reels". Email: el tuyo.
   - Si te pregunta por un portfolio comercial, podés elegir "No conectar".
3. **Abrí la configuración de Instagram.** En el menú de la app entrá a **Casos de uso** → **Personalizar** → **Configuración de la API con inicio de sesión para empresas de Instagram**. En inglés figura como *API setup with Instagram business login*.
4. **Agregá tu cuenta.** En el paso **Generar tokens de acceso** tocá **Agregar cuenta**, iniciá sesión con tu Instagram y aceptá todos los permisos.
5. **Generá y copiá el token.** Al lado de tu cuenta tocá **Generar token**. Es un texto largo que empieza con `IG`: copialo entero.
6. **Pegalo en la app** (la pantalla que aparece la primera vez) y tocá **Conectar**.

**Si al agregar la cuenta te dice que no tiene permiso:** en la app de Meta andá a **Roles de la app** → **Roles** → **Agregar personas** → **Evaluador de Instagram** y escribí tu usuario. Después aceptá la invitación en instagram.com → Configuración → **Apps y sitios web** → **Invitaciones de evaluador**, y volvé al paso 4.

**Para tener en cuenta:**
- No hace falta pasar la revisión de Meta: la app queda en "modo desarrollo" y funciona con tu propia cuenta.
- El token dura 60 días, pero la app lo renueva sola mientras la uses al menos una vez por semana. Si alguna vez vence, generá otro (paso 5) y pegalo con **Cambiar token**.
- También acepta un token de Facebook (`EAA…`) de una página conectada a la cuenta de Instagram.

**Si ya tenés un token del Business Manager** (empieza con `EAA` y es de un *usuario del sistema*), también funciona:
1. Pegalo en la app y tocá **Conectar**.
2. Si ese token tiene permisos sólo de Instagram, Meta no deja ver a qué cuenta pertenece, así que la app te pide el **ID de la cuenta de Instagram**.
3. El ID está en [business.facebook.com/settings](https://business.facebook.com/settings) → **Cuentas** → **Cuentas de Instagram** → tu cuenta: es el número de **Identificador** que aparece debajo del nombre (sólo números, suele empezar con `1784`).
4. Pegalo y tocá **Conectar**. La app comprueba con tu token que el ID sea de una cuenta que ese token puede manejar antes de guardarlo.
5. Si te dice que no corresponde: en **Usuarios del sistema**, asignale al usuario del token la cuenta de Instagram (**Asignar activos** → **Cuentas de Instagram** → control total) y volvé a probar.

Este token no vence, así que no hace falta renovarlo.
- Los permisos que usa son `instagram_business_basic`, `instagram_business_content_publish` e `instagram_business_manage_insights`.
- Los nombres de los botones pueden variar un poco según el idioma o si Meta actualiza el panel.

## Editar con IA

La pestaña **Editar** usa [Claude Code](https://claude.com/claude-code), que tiene que estar instalado en la compu y con la sesión iniciada:

```
curl -fsSL https://claude.ai/install.sh | bash
claude        # la primera vez, para iniciar sesión
```

Cada edición trabaja en su propia carpeta, `datos/ediciones/<id>/`. Ahí quedan:
- el video bruto;
- las referencias;
- `ESTILO.md`, con el estilo que Claude sacó de las referencias;
- `final.mp4`.

El video editado se puede ver, descargar o mandar directo a **Subir reels**.

## Privacidad

Todo lo tuyo queda en la carpeta `datos/`, que está excluida de git (`.gitignore`). Ahí se guardan:
- el token, en `config.json`, con permisos de lectura sólo para tu usuario;
- el calendario;
- los videos programados;
- las ediciones.

La app atiende únicamente desde tu propia compu (127.0.0.1) y nunca muestra el token.

## Estructura

```
app/server.py     servidor local + programador (publica lo que vence cada 30 s)
app/ig.py         API de Instagram: token, publicación con subida directa, estadísticas
app/editar.py     ediciones con Claude Code
app/index.html    interfaz
app/web/          estilos, estadísticas y análisis
datos/            (se crea solo) token, calendario, videos y ediciones
```
