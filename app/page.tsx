import { redirect } from 'next/navigation';

/**
 * Raíz de la PWA (T14, fix S2): el manifest usa start_url "/"
 * y hasta T13 no existía ninguna ruta "/" (404 al abrir la app).
 * La raíz redirige a Entreno, la pestaña principal.
 */
export default function HomePage() {
  redirect('/entreno');
}
