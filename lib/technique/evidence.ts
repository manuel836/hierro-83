/** Referencias de docs/evidencia-tecnica.md, las que citan las sugerencias del video. */

export type TechniqueEvidenceId =
  | 'pallares-2021'
  | 'weakley-2023'
  | 'bakhshinejad-2025'
  | 'helms-2017'
  | 'fry-2003'
  | 'gomes-2022'
  | 'lee-2019'
  | 'pangan-2021'
  | 'pereira-2022'
  | 'kristiansen-2019'
  | 'madsen-1984'
  | 'mausehund-2023'
  | 'noteboom-2024'
  | 'gonzalez-badillo-2010'
  | 'martinez-cava-2020'
  | 'orange-2022'
  | 'orange-2020'
  | 'banyard-2017';

export interface TechniqueEvidence {
  id: TechniqueEvidenceId;
  cite: string;
  title: string;
  level: 'A' | 'B' | 'C';
  doi?: string;
  url?: string;
}

const ref = (
  id: TechniqueEvidenceId,
  cite: string,
  title: string,
  doi: string,
  level: TechniqueEvidence['level'],
): TechniqueEvidence => ({ id, cite, title, doi, level });

export const TECHNIQUE_EVIDENCE: Record<TechniqueEvidenceId, TechniqueEvidence> = {
  'pallares-2021': ref('pallares-2021', 'Pallarés et al., 2021', 'Effects of range of motion on resistance training adaptations: A systematic review and meta-analysis', '10.1111/sms.14006', 'A'),
  'weakley-2023': ref('weakley-2023', 'Weakley et al., 2023', 'The Effect of Feedback on Resistance Training Performance and Adaptations: A Systematic Review and Meta-analysis', '10.1007/s40279-023-01877-2', 'A'),
  'bakhshinejad-2025': ref('bakhshinejad-2025', 'Bakhshinejad et al., 2025', 'Effects of Intensity and Fatigue on the Kinetics and Kinematics of the Barbell Squat, Bench Press, and Deadlift in Experienced Lifters: A Systematic Review', '10.1186/s40798-025-00921-x', 'A'),
  'helms-2017': ref('helms-2017', 'Helms et al., 2017', 'RPE and Velocity Relationships for the Back Squat, Bench Press, and Deadlift in Powerlifters', '10.1519/JSC.0000000000001517', 'C'),
  'fry-2003': ref('fry-2003', 'Fry et al., 2003', 'Effect of knee position on hip and knee torques during the barbell squat', '10.1519/1533-4287(2003)017<0629:eokpoh>2.0.co;2', 'C'),
  'gomes-2022': ref('gomes-2022', 'Gomes et al., 2022', 'Is there a relationship between back squat depth, ankle flexibility, and Achilles tendon stiffness?', '10.1080/14763141.2019.1690569', 'C'),
  'lee-2019': ref('lee-2019', 'Lee et al., 2019', 'Heel-Raised Foot Posture Does Not Affect Trunk and Lower Extremity Biomechanics During a Barbell Back Squat in Recreational Weight lifters', '10.1519/JSC.0000000000001938', 'C'),
  'pangan-2021': ref('pangan-2021', 'Pangan y Leineweber, 2021', 'Footwear and Elevated Heel Influence on Barbell Back Squat: A Review', '10.1115/1.4050820', 'C'),
  'pereira-2022': ref('pereira-2022', 'Pereira et al., 2022', 'Patellofemoral Pain Syndrome Risk Associated with Squats: A Systematic Review', '10.3390/ijerph19159241', 'A'),
  'kristiansen-2019': ref('kristiansen-2019', 'Kristiansen et al., 2019', 'Inter- and intra-individual variability in the kinematics of the back squat', '10.1016/j.humov.2019.102510', 'C'),
  'madsen-1984': {
    id: 'madsen-1984',
    cite: 'Madsen y McLaughlin, 1984',
    title: 'Kinematic factors influencing performance and injury risk in the bench press exercise',
    level: 'C',
    url: 'https://pubmed.ncbi.nlm.nih.gov/6493018/',
  },
  'mausehund-2023': ref('mausehund-2023', 'Mausehund y Krosshaug, 2023', 'Understanding Bench Press Biomechanics-Training Expertise and Sex Affect Lifting Technique and Net Joint Moments', '10.1519/JSC.0000000000004191', 'C'),
  'noteboom-2024': ref('noteboom-2024', 'Noteboom et al., 2024', 'Effects of bench press technique variations on musculoskeletal shoulder loads and potential injury risk', '10.3389/fphys.2024.1393235', 'C'),
  'gonzalez-badillo-2010': ref('gonzalez-badillo-2010', 'González-Badillo y Sánchez-Medina, 2010', 'Movement velocity as a measure of loading intensity in resistance training', '10.1055/s-0030-1248333', 'C'),
  'martinez-cava-2020': ref('martinez-cava-2020', 'Martínez-Cava et al., 2020', 'Reliability of technologies to measure the barbell velocity: Implications for monitoring resistance training', '10.1371/journal.pone.0232465', 'C'),
  'orange-2022': ref('orange-2022', 'Orange et al., 2022', 'Comparison of the effects of velocity-based vs. traditional resistance training methods on adaptations in strength, power, and sprint speed: A systematic review, meta-analysis, and quality of evidence appraisal', '10.1080/02640414.2022.2059320', 'A'),
  'orange-2020': ref('orange-2020', 'Orange et al., 2020', 'Effects of In-Season Velocity- Versus Percentage-Based Training in Academy Rugby League Players', '10.1123/ijspp.2019-0058', 'B'),
  'banyard-2017': ref('banyard-2017', 'Banyard et al., 2017', 'Reliability and Validity of the Load-Velocity Relationship to Predict the 1RM Back Squat', '10.1519/JSC.0000000000001657', 'C'),
};
