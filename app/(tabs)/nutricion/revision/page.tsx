import { redirect } from 'next/navigation';

/** Se juntó con la otra: la dirección vieja lleva a la revisión única. */
export default function RevisionPage() {
  redirect('/revision');
}
