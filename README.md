# DayFlow

Un sistema personal de productividad pensado para estudiar: tareas, asignaturas con notas, exámenes
con plan de estudio, horario de clases, hábitos, metas, agenda y modo enfoque, todo conectado en una
sola app. Funciona sin cuenta y sin conexión; inicia sesión solo si quieres el mismo espacio en
varios dispositivos. Está en español.

## Puesta en marcha

```bash
npm install
npm run dev
```

Abre **http://localhost:5174**.

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con recarga en caliente |
| `npm run build` | Comprueba los tipos y compila a `dist/` |
| `npm run preview` | Sirve la versión compilada (la única donde actúa el service worker) |
| `npm run typecheck` | Solo comprobación de tipos |

No hace falta `.env`: la sincronización viene configurada y es opcional. La compilación es estática,
con rutas por hash (`#/tasks`) y rutas relativas, así que se puede alojar en cualquier sitio, en la
raíz de un dominio o en una subcarpeta, sin reglas de reescritura.

## Qué incluye

- **Hoy**: puntuación del día, tareas, clases de hoy, próximos exámenes, agenda, hábitos, metas y los
  últimos entrenos de PepeLift (solo terminados).
- **Asignaturas**: créditos, periodo, profesorado, aula y enlace al aula virtual. Todo lo demás
  (tareas, bloques, sesiones de enfoque, clases) cuelga de ellas y toma su color.
- **Evaluación y notas**: tú defines las partes de cada asignatura (peso, nota, mínimo, fecha). Calcula
  la nota actual, la máxima posible y **qué nota necesitas** para llegar a un objetivo, respetando los
  mínimos. Nota media del expediente ponderada por créditos. Cada asignatura puede dividirse en
  **bloques** con su propio peso (trimestres 25/35/35) y, dentro de cada bloque, **apartados** («Exámenes» 80 %,
  «Trabajos» 20 %): las partes pesan dentro de su apartado, el apartado dentro de su bloque y el bloque sobre
  la nota final. Un bloque sin apartados guarda sus partes directamente (también sirve «Exámenes» y «Trabajos» como bloques). Cada asignatura elige cómo cuentan los bloques: por peso, como **trimestres** (media según su peso) o **evaluación continua** (la final es solo la del último trimestre). Arriba en Asignaturas salen las medias de todas las asignaturas en cada evaluación y la final, sobre lo evaluado cuando faltan notas. En Horario → «Periodo y evaluaciones» se ponen las fechas de inicio y fin de la 1.ª, 2.ª y 3.ª evaluación: las asignaturas sin trimestres propios cuentan cada nota con fecha en la evaluación que la contiene. Cada bloque puede tener una **recuperación**
  aparte de los exámenes (sustituye a la nota del bloque si la mejora). Sin bloques, todo funciona como siempre.
- **Exámenes**: cuenta atrás, siguiente examen y pasados. **Plan de estudio automático**: reparte
  sesiones entre hoy y la víspera en los huecos libres de la agenda, esquivando clases.
- **Horario**: clases semanales con varios días a la vez, tipo, aula, periodo de clases y días sin clase.
- **Captura rápida y `Ctrl+K`**: «entrega SI viernes 23:59 !alta ~2h» crea la tarea entendiendo fecha,
  hora, prioridad, asignatura y duración. La paleta también busca y navega.
- **Agenda**: como el calendario del móvil: mes en cuadrícula de colores con el detalle del día debajo, más semana y día con rejilla de horas. Se añade escribiendo en lenguaje natural (tarea o bloque) y, en el móvil, con pulsación larga sobre una hora.
- **Tareas**: lista y tablero, filtros, arrastrar y soltar (en escritorio).
- **Hábitos, metas, agenda semanal, modo enfoque (pomodoro) y análisis.** El cronómetro de enfoque se vincula a una asignatura, una tarea y el **examen** para el que estudias; cada examen muestra el tiempo de enfoque acumulado. El temporizador sigue contando en cualquier pantalla: fuera de Enfoque aparece como una tarjeta arriba a la derecha (pausa, parar, terminar), sobrevive a recargar y avisa al acabar.
- **App instalable y avisos**: se instala en el móvil u ordenador, abre sin conexión y avisa de clases,
  estudio, entregas y exámenes.

## Datos y privacidad

- **Local primero**: el estado vive en `localStorage` (`dayflow.state.v1`) y se valida entero al cargar,
  importar o recibir de la nube (`sanitizeState` en `src/lib/storage.ts`). Cualquier campo nuevo del
  modelo debe añadirse ahí o se descartará.
- **Sincronización opcional**: cuentas de email y contraseña con Supabase Auth. Una fila por usuario en
  `public.dayflow_states` con el espacio entero como JSON. Row-level security activada: cada usuario solo
  ve la suya. La clave publicable de `src/lib/supabase.ts` está pensada para ir en el código del
  navegador; lo que protege los datos es RLS. Se puede sustituir con `VITE_SUPABASE_URL` y
  `VITE_SUPABASE_ANON_KEY`.
- **Qué no se sincroniza**: los ajustes (tema, objetivos) y las preferencias de avisos, que son de cada
  dispositivo.
- **Varios dispositivos**: los cambios se **combinan**, no se pisan (`src/lib/merge.ts`). Cada dispositivo
  guarda la última versión que coincidía con la nube; al sincronizar compara esa base con lo suyo y con lo
  de la nube y combina elemento a elemento (por `id`) y campo a campo: lo que añade cada lado se conserva,
  un borrado se respeta si el otro lado no tocó ese elemento, y si ambos cambian el mismo campo gana el
  dispositivo que está sincronizando. Borrar en uno y editar en otro conserva la edición. La nube se mira al
  abrir la app, al volver a ella, al recuperar la red y cada 30 s; se guarda solo si la nube sigue como la
  dejó este dispositivo (si no, primero se combina). Las listas de días de un hábito se combinan como
  conjuntos. Si al iniciar sesión hay datos de **otra cuenta** en el dispositivo, se pregunta cuál conservar.
  Un dispositivo recién estrenado adopta la nube tal cual.
- **Entrenos**: DayFlow lee las tablas de PepeLift (mismo proyecto de Supabase y mismas cuentas) en solo
  lectura. Nunca escribe en ellas.

## Avisos: qué pueden y qué no

- **Con sesión de la nube iniciada**: los avisos son notificaciones push y llegan **aunque DayFlow esté
  cerrado**. Cada dispositivo se registra en Supabase y sube su calendario de avisos de los próximos
  7 días (`lib/push.ts`, `features/notifications/PushSync.tsx`); un trabajo de `pg_cron` mira cada minuto si
  toca algo y llama a la función `dayflow-push`, que lo envía con Web Push (VAPID). Se renueva al abrir la
  app o cambiar algo. El móvil lo refleja en el reloj emparejado si el reloj deja pasar esa app.
- **Sin sesión** (o en un navegador sin push): DayFlow los muestra desde el propio navegador mientras está
  abierto, en una pestaña o como app instalada en segundo plano.
- En iPhone, los avisos solo existen con la app instalada en la pantalla de inicio.

El servidor son tres tablas (`dayflow_push_subscriptions`, `dayflow_push_queue`, `dayflow_push_config`, todas
con RLS; la última solo la lee la función), dos funciones SQL, el trabajo de cron y la función
[`supabase/functions/dayflow-push`](supabase/functions/dayflow-push/index.ts). La clave privada VAPID se
crea en el servidor la primera vez y nunca sale de él; la pública está en `lib/push.ts`. La función se
despliega con `supabase functions deploy dayflow-push --no-verify-jwt` (hace su propia autenticación).

## Estructura

```
src/
  types.ts                 Modelo de datos
  lib/                     Lógica pura, sin React: notas, exámenes, horario, captura rápida, avisos…
  store/                   Reducer único (AppStore) y motor de sincronización (SyncProvider)
  features/                Una carpeta por pantalla (today, tasks, subjects, exams, timetable…)
  components/              Interfaz común (Card, Modal, Field…) y la estructura de la app
  i18n/es.ts               Textos y autoridad de claves
public/                    Manifiesto, service worker (sw.js) e iconos
```

Sin librerías de más a propósito: router por hash propio, gráficos en SVG a mano, arrastrar y soltar
nativo, un solo reducer y un diccionario tipado en lugar de una librería de i18n.

## Publicar (Vercel)

1. Sube este repositorio a GitHub.
2. En Vercel, **Add New → Project** e importa el repositorio. Vercel detecta Vite: no cambies nada
   (comando `npm run build`, salida `dist`). No necesita variables de entorno.
3. Cuando tengas la dirección, añádela en Supabase → **Authentication → URL Configuration** (Site URL y
   Redirect URLs). Sin eso, el enlace del correo de confirmación de una cuenta nueva no volvería a la app.
4. HTTPS es obligatorio para instalar la app y para los avisos; Vercel ya lo da.

Cada `git push` a `main` se despliega solo.
