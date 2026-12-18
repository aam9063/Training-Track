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

export default function TermsConditions() {
  useSEO({
    title: 'Términos y condiciones — TrainingTrack',
    description: 'Condiciones de uso de TrainingTrack: servicio gratuito con límites de uso, cuentas, uso aceptable y responsabilidades.',
    path: '/terminos-y-condiciones',
  });

  return (
    <div className="min-h-screen bg-mist pb-6 pt-3">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-10">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Términos y condiciones</h1>
        <p className="text-sm text-ink-muted">Última actualización: diciembre de 2026</p>

        <Section title="Objeto">
          <p>
            TrainingTrack es un servicio gratuito de entrenamiento para corredores, ciclistas y triatletas que incluye un
            asistente con inteligencia artificial, un calendario de sesiones, análisis de entrenamientos y una biblioteca de
            sesiones. Al crear una cuenta aceptas estas condiciones.
          </p>
        </Section>

        <Section title="Gratuidad y límites de uso">
          <p>
            El servicio no tiene planes de pago ni suscripciones. Para que sea sostenible, las funciones de IA tienen límites
            de uso diarios o semanales por usuario. Estos límites pueden ajustarse y se muestran en la aplicación cuando se
            alcanzan.
          </p>
        </Section>

        <Section title="Cuenta y uso aceptable">
          <ul className="flex list-disc flex-col gap-1.5 pl-5">
            <li>Debes tener al menos 16 años y ofrecer datos veraces al registrarte.</li>
            <li>Eres responsable de mantener segura tu cuenta (Google o email y contraseña).</li>
            <li>No está permitido usar el servicio para actividades ilícitas ni intentar abusar de la API o de las cuotas.</li>
            <li>Puedes eliminar tu cuenta en cualquier momento desde tu perfil.</li>
          </ul>
        </Section>

        <Section title="No es consejo médico">
          <p>
            El asistente, los planes y los análisis son información general de entrenamiento y no constituyen consejo médico,
            nutricional ni diagnóstico. Si tienes dolor, una lesión o una condición de salud, consulta a un profesional antes
            de seguir un plan.
          </p>
        </Section>

        <Section title="Datos de entrenamiento y plataformas externas">
          <p>
            Los datos de entrenamiento provienen de intervals.icu o de otras fuentes que tú conectas. Strava se ofrece solo como
            visualización y sus datos nunca se envían a la IA. El uso de intervals.icu, Strava o los dispositivos de terceros se
            rige también por sus propias condiciones. Más información en nuestra{' '}
            <a className="underline" href="/privacidad">política de privacidad</a>.
          </p>
        </Section>

        <Section title="Disponibilidad y cambios">
          <p>
            Procuramos mantener el servicio disponible, pero puede haber interrupciones por mantenimiento o causas ajenas. La
            IA puede cometer errores: revisa siempre los planes y las recomendaciones antes de seguirlos. Podemos modificar
            estas condiciones, notificando los cambios relevantes con al menos 30 días de antelación.
          </p>
        </Section>

        <Section title="Ley aplicable">
          <p>Estas condiciones se rigen por la legislación española, con la competencia de los juzgados de Alicante.</p>
        </Section>
      </main>
      <SiteFooter />
    </div>
  );
}
