/**
 * Referencias de docs/evidencia-rutinas.md y los tramos de volumen de
 * Pelland. Toda regla del generador cita alguna o se marca como práctica.
 */
import type { Evidence, EvidenceId, VolumeTier } from './types';

const ref = (
  id: EvidenceId,
  cite: string,
  title: string,
  doi: string,
  level: Evidence['level'],
): Evidence => ({ id, cite, title, doi, level });

const LIST: Evidence[] = [
  ref('pelland-2026', 'Pelland et al., 2026', 'The Resistance Training Dose Response: Meta-Regressions Exploring the Effects of Weekly Volume and Frequency on Muscle Hypertrophy and Strength Gains', '10.1007/s40279-025-02344-w', 'A'),
  ref('remmert-2026', 'Remmert et al., 2026', 'Is There Too Much of a Good Thing? Meta-regressions of the Effect of Per-Session Volume on Hypertrophy and Strength: A Systematic Review', '10.1007/s40279-026-02590-6', 'A'),
  ref('acsm-2026', 'ACSM, 2026', 'American College of Sports Medicine Position Stand. Resistance Training Prescription for Muscle Function, Hypertrophy, and Physical Performance in Healthy Adults: An Overview of Reviews', '10.1249/mss.0000000000003897', 'A'),
  ref('robinson-2024', 'Robinson et al., 2024', 'Exploring the Dose-Response Relationship Between Estimated Resistance Training Proximity to Failure, Strength Gain, and Muscle Hypertrophy: A Series of Meta-Regressions', '10.1007/s40279-024-02069-2', 'A'),
  ref('lopez-2021', 'Lopez et al., 2021', 'Resistance Training Load Effects on Muscle Hypertrophy and Strength Gain: Systematic Review and Network Meta-analysis', '10.1249/MSS.0000000000002585', 'A'),
  ref('singer-2024', 'Singer et al., 2024', 'Give it a rest: a systematic review with Bayesian meta-analysis on the effect of inter-set rest interval duration on muscle hypertrophy', '10.3389/fspor.2024.1429789', 'A'),
  ref('schoenfeld-2019', 'Schoenfeld et al., 2019', 'How many times per week should a muscle be trained to maximize muscle hypertrophy? A systematic review and meta-analysis of studies examining the effects of resistance training frequency', '10.1080/02640414.2018.1555906', 'A'),
  ref('kassiano-2022', 'Kassiano et al., 2022', 'Does Varying Resistance Exercises Promote Superior Muscle Hypertrophy and Strength Gains? A Systematic Review', '10.1519/JSC.0000000000004258', 'A'),
  ref('androulakis-2020', 'Androulakis-Korakakis et al., 2020', 'The Minimum Effective Training Dose Required to Increase 1RM Strength in Resistance-Trained Men: A Systematic Review and Meta-Analysis', '10.1007/s40279-019-01236-0', 'A'),
  ref('androulakis-2021', 'Androulakis-Korakakis et al., 2021', 'The Minimum Effective Training Dose Required for 1RM Strength in Powerlifters', '10.3389/fspor.2021.713655', 'C'),
  ref('currier-2023', 'Currier et al., 2023', 'Resistance training prescription for muscle strength and hypertrophy in healthy adults: a systematic review and Bayesian network meta-analysis', '10.1136/bjsports-2023-106807', 'A'),
  ref('travis-2020', 'Travis et al., 2020', 'Tapering and Peaking Maximal Strength for Powerlifting Performance: A Review', '10.3390/sports8090125', 'C'),
  ref('iversen-2021', 'Iversen et al., 2021', 'No Time to Lift? Designing Time-Efficient Training Programs for Strength and Hypertrophy: A Narrative Review', '10.1007/s40279-021-01490-1', 'C'),
  ref('superset-2025', 'Zhang et al., 2025', 'Superset Versus Traditional Resistance Training Prescriptions: A Systematic Review and Meta-analysis Exploring Acute and Chronic Effects on Mechanical, Metabolic, and Perceptual Variables', '10.1007/s40279-025-02176-8', 'A'),
  ref('split-2024', 'Ramos-Campo et al., 2024', 'Efficacy of Split Versus Full-Body Resistance Training on Strength and Muscle Growth: A Systematic Review With Meta-Analysis', '10.1519/JSC.0000000000004774', 'A'),
  ref('volume-increase-2025', 'Barsuhn et al., 2025', 'Training volume increases or maintenance based on previous volume: the effects on muscular adaptations in trained males', '10.1152/japplphysiol.00476.2024', 'B'),
  ref('coleman-2024', 'Coleman et al., 2024', 'Gaining more from doing less? The effects of a one-week deload period during supervised resistance training on muscular adaptations', '10.7717/peerj.16777', 'B'),
  ref('deload-2026', 'Pancar et al., 2026', 'Effects of deload periods in resistance training on muscle hypertrophy and strength endurance in untrained young men using a randomized within subject design', '10.1038/s41598-026-40612-5', 'B'),
  ref('hickmott-2022', 'Hickmott et al., 2022', 'The Effect of Load and Volume Autoregulation on Muscular Strength and Hypertrophy: A Systematic Review and Meta-Analysis', '10.1186/s40798-021-00404-9', 'A'),
  ref('halperin-2022', 'Halperin et al., 2022', 'Accuracy in Predicting Repetitions to Task Failure in Resistance Exercise: A Scoping Review and Exploratory Meta-analysis', '10.1007/s40279-021-01559-x', 'A'),
  ref('smith-2017', 'Smith et al., 2017', 'Should exercises be painful in the management of chronic musculoskeletal pain? A systematic review and meta-analysis', '10.1136/bjsports-2016-097383', 'A'),
  ref('moesgaard-2022', 'Moesgaard et al., 2022', 'Effects of Periodization on Strength and Muscle Hypertrophy in Volume-Equated Resistance Training Programs: A Systematic Review and Meta-analysis', '10.1007/s40279-021-01636-1', 'A'),
  ref('grgic-2022', 'Grgic et al., 2022', 'Effects of resistance training performed to repetition failure or non-failure on muscular strength and hypertrophy: A systematic review and meta-analysis', '10.1016/j.jshs.2021.01.007', 'A'),
  ref('schumann-2022', 'Schumann et al., 2022', 'Compatibility of Concurrent Aerobic and Strength Training for Skeletal Muscle Size and Function: An Updated Systematic Review and Meta-Analysis', '10.1007/s40279-021-01587-7', 'A'),
  ref('machines-2022', 'Heidel et al., 2022', 'Machines and free weight exercises: a systematic review and meta-analysis comparing changes in muscle size, strength, and power', '10.23736/S0022-4707.21.12929-9', 'A'),
  ref('saw-2016', 'Saw et al., 2016', 'Monitoring the athlete training response: subjective self-reported measures trump commonly used objective measures: a systematic review', '10.1136/bjsports-2015-094758', 'A'),
  ref('craven-2022', 'Craven et al., 2022', 'Effects of Acute Sleep Loss on Physical Performance: A Systematic and Meta-Analytical Review', '10.1007/s40279-022-01706-y', 'A'),
  ref('dejong-2025', 'DeJong Lempke et al., 2025', 'Impaired neuromusculoskeletal response to training stimuli associated with low energy availability: a systematic review', '10.1136/bjsports-2025-110096', 'A'),
];

export const EVIDENCE = Object.fromEntries(
  LIST.map((item) => [item.id, item]),
) as Record<EvidenceId, Evidence>;

/** Tramos de series fraccionales por músculo y semana (Pelland, tabla 3). */
export function tierOf(sets: number): VolumeTier {
  if (sets < 4) return 'below-minimum';
  if (sets < 5) return 'minimum';
  if (sets <= 10) return 'higher';
  if (sets <= 18) return 'intermediate';
  if (sets <= 29) return 'lower';
  return 'lowest';
}
