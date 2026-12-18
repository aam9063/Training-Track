import { SiteFooter, SiteHeader } from '../features/landing';
import useSEO from '../hooks/useSEO';

function Section({ title, children }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      <div className="flex flex-col gap-2 text-sm leading-relaxed text-ink-soft">{children}</div>
    </section>
  );
}

export default function PrivacyPolicy() {
  useSEO({
    title: 'Política de privacidad — TrainingTrack',
    description: 'Cómo tratamos tus datos en TrainingTrack: cuenta, actividades de intervals.icu, uso de la IA y tus derechos.',
    path: '/privacidad',
  });

  return (
    <div className="min-h-screen bg-mist pb-6 pt-3">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Política de privacidad</h1>
        <p className="text-sm text-ink-muted">Última actualización: diciembre de 2026</p>

        <Section title="Responsable">
          <p>
            TrainingTrack (Alicante, España) es responsable del tratamiento de los datos descritos en esta política. Puedes
            contactarnos en <a className="underline" href="mailto:info@trainingtrack.es">info@trainingtrack.es</a>.
          </p>
        </Section>

        <Section title="Datos que tratamos">
          <ul className="flex list-disc flex-col gap-1.5 pl-5">
            <li>Cuenta: email, nombre y apellidos, y datos de autenticación (Google o email y contraseña).</li>
            <li>Perfil de atleta: deportes, umbrales (FC máxima, FTP, ritmo umbral), peso, altura, unidad e idioma.</li>
            <li>
              Datos de entrenamiento importados de intervals.icu: actividades, series de datos (pulsaciones, potencia, ritmo,
              distancia, altitud y recorrido) y registros de bienestar (sueño, HRV, frecuencia cardiaca en reposo, peso).
            </li>
            <li>Conversaciones con el asistente, planes generados y análisis.</li>
            <li>Uso de la IA (contadores de cuotas y consumos de tokens) para mantener los límites de uso.</li>
            <li>Suscripción a notificaciones push, si la activas.</li>
          </ul>
        </Section>

        <Section title="Strava">
          <p>
            Si conectas Strava, sus actividades se importan únicamente para visualización (lista y mapa). Nunca se envían a la
            IA: la política de API de Strava lo prohíbe. Esos datos se conservan como máximo 7 días y se borran de forma
            inmediata cuando revocas la conexión.
          </p>
        </Section>

        <Section title="Inteligencia artificial">
          <p>
            Las peticiones al asistente, al generador de planes y al análisis de métricas se envían a NaN Builders como
            proveedor de modelos (chat, embeddings y voz a texto), que actúa como encargado del tratamiento por nuestra
            cuenta. Solo se le envían los datos de intervals.icu del atleta y nunca los datos de Strava.
          </p>
          <p>
            El dictado puede usar el reconocimiento de voz del propio navegador o, cuando no está disponible, la
            transcripción en nuestro servidor. Las grabaciones no se almacenan. La voz a texto del asistente solo recibe el
            audio para devolver el texto, que podrás revisar antes de enviarlo.
          </p>
        </Section>

        <Section title="Finalidades y base legal">
          <ul className="flex list-disc flex-col gap-1.5 pl-5">
            <li>Prestar el servicio (cuenta, asistente, planes, calendario y análisis): ejecución del contrato.</li>
            <li>Seguridad, prevención de abuso y cumplimiento de las cuotas: interés legítimo.</li>
            <li>Obligaciones legales: normativa aplicable.</li>
          </ul>
        </Section>

        <Section title="Conservación y derechos">
          <p>
            Conservamos los datos mientras la cuenta esté activa. Puedes exportar tus datos o eliminar tu cuenta desde tu
            perfil; al eliminarla se borran tu perfil, conexiones, actividades, planes, conversaciones y análisis.
          </p>
          <p>
            Puedes ejercer tus derechos de acceso, rectificación, supresión, portabilidad, oposición y limitación escribiendo
            a <a className="underline" href="mailto:info@trainingtrack.es">info@trainingtrack.es</a>. Si lo necesitas, puedes
            reclamar ante la Agencia Española de Protección de Datos (aepd.es).
          </p>
        </Section>

        <Section title="Destinatarios y seguridad">
          <p>
            Nos apoyamos en proveedores de infraestructura: Supabase (base de datos, autenticación y funciones), Vercel
            (alojamiento web), intervals.icu (origen de los datos de entrenamiento) y NaN Builders (modelos de IA). Aplicamos
            medidas técnicas como el aislamiento por atleta en la base de datos (RLS) y el cifrado de los tokens de conexión.
          </p>
        </Section>

        <Section title="Cookies y almacenamiento local">
          <p>
            Usamos almacenamiento local técnico para mantener la sesión, el idioma y el tema, y una analítica agregada de
            uso de la web. No vendemos datos ni usamos publicidad personalizada.
          </p>
        </Section>
      </main>
      <SiteFooter />
    </div>
  );
}
