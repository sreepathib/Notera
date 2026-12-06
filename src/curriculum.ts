import type { Book, Kind } from './data';

// Chapter titles follow the rationalised NCERT Class XII textbooks. Topics are
// optional prompts for naming class notes, rather than an exhaustive syllabus.
const curriculum = {
  Physics: {
    'Electric Charges and Fields': ['Coulomb’s law', 'Electric field lines', 'Gauss’s law'],
    'Electrostatic Potential and Capacitance': [
      'Equipotential surfaces',
      'Parallel-plate capacitors',
      'Energy stored in a capacitor',
    ],
    'Current Electricity': ['Drift velocity', 'Kirchhoff’s rules', 'Wheatstone bridge'],
    'Moving Charges and Magnetism': ['Biot–Savart law', 'Ampère’s circuital law', 'Moving-coil galvanometer'],
    'Magnetism and Matter': ['Magnetic dipoles', 'Magnetisation', 'Magnetic properties of materials'],
    'Electromagnetic Induction': ['Magnetic flux', 'Faraday’s law', 'Lenz’s law'],
    'Alternating Current': ['Inductive reactance', 'Series LCR circuits', 'Transformers'],
    'Electromagnetic Waves': [
      'Displacement current',
      'Properties of electromagnetic waves',
      'Electromagnetic spectrum',
    ],
    'Ray Optics and Optical Instruments': ['Refraction', 'Lens formula derivation', 'Optical instruments'],
    'Wave Optics': ['Huygens’ principle', 'Young’s double-slit experiment', 'Single-slit diffraction'],
    'Dual Nature of Radiation and Matter': [
      'Photoelectric effect',
      'Einstein’s photoelectric equation',
      'de Broglie wavelength',
    ],
    Atoms: ['Rutherford scattering', 'Bohr model', 'Hydrogen spectrum'],
    Nuclei: ['Nuclear size', 'Binding energy', 'Fission and fusion'],
    'Semiconductor Electronics: Materials, Devices and Simple Circuits': [
      'Intrinsic semiconductors',
      'The p–n junction',
      'Diode rectifiers',
    ],
  },
  Chemistry: {
    Solutions: ['Concentration of solutions', 'Raoult’s law', 'Colligative properties'],
    Electrochemistry: ['Galvanic cells', 'Nernst equation', 'Molar conductivity'],
    'Chemical Kinetics': ['Rate laws', 'First-order reactions', 'Arrhenius equation'],
    'The d- and f-Block Elements': ['Oxidation states', 'Lanthanoid contraction', 'Properties of actinoids'],
    'Coordination Compounds': [
      'Ligands and coordination number',
      'Coordination nomenclature',
      'Crystal field theory',
    ],
    'Haloalkanes and Haloarenes': [
      'Carbon–halogen bonds',
      'Nucleophilic substitution',
      'Reactivity of haloarenes',
    ],
    'Alcohols, Phenols and Ethers': [
      'Classification of alcohols',
      'Acidity of phenols',
      'Properties of ethers',
    ],
    'Aldehydes, Ketones and Carboxylic Acids': [
      'The carbonyl group',
      'Nucleophilic addition',
      'Acidity of carboxylic acids',
    ],
    Amines: ['Classification of amines', 'Basicity of amines', 'Diazonium salts'],
    Biomolecules: ['Carbohydrates', 'Proteins', 'Nucleic acids'],
  },
  Mathematics: {
    'Relations and Functions': ['Equivalence relations', 'One-to-one functions', 'Onto functions'],
    'Inverse Trigonometric Functions': [
      'Principal values',
      'Domains and ranges',
      'Inverse trigonometric graphs',
    ],
    Matrices: ['Types of matrices', 'Matrix multiplication', 'Invertible matrices'],
    Determinants: ['Minors and cofactors', 'Adjoint of a matrix', 'Solving linear equations'],
    'Continuity and Differentiability': [
      'Continuity at a point',
      'Implicit differentiation',
      'Logarithmic differentiation',
    ],
    'Application of Derivatives': [
      'Rates of change',
      'Increasing and decreasing functions',
      'Maxima and minima',
    ],
    Integrals: ['Integration by substitution', 'Integration by parts', 'Definite integrals'],
    'Application of Integrals': ['Area under a curve', 'Area bounded by a line and a curve'],
    'Differential Equations': [
      'Order and degree',
      'Separation of variables',
      'Linear differential equations',
    ],
    'Vector Algebra': ['Direction cosines', 'Dot product', 'Cross product'],
    'Three Dimensional Geometry': [
      'Equation of a line',
      'Angle between two lines',
      'Shortest distance between two lines',
    ],
    'Linear Programming': ['Formulating constraints', 'Feasible regions', 'Graphical optimisation'],
    Probability: ['Conditional probability', 'Independent events', 'Bayes’ theorem'],
  },
  Biology: {
    'Sexual Reproduction in Flowering Plants': ['Pollination', 'Double fertilisation', 'Seed development'],
    'Human Reproduction': ['Gametogenesis', 'Menstrual cycle', 'Fertilisation and implantation'],
    'Reproductive Health': ['Contraception', 'Infertility', 'Assisted reproductive technologies'],
    'Principles of Inheritance and Variation': [
      'Mendelian inheritance',
      'Linkage and recombination',
      'Pedigree analysis',
    ],
    'Molecular Basis of Inheritance': ['DNA structure', 'Transcription', 'The genetic code'],
    Evolution: ['Evidence for evolution', 'Natural selection', 'Hardy–Weinberg principle'],
    'Human Health and Disease': ['Innate and acquired immunity', 'Common human diseases', 'Cancer'],
    'Microbes in Human Welfare': ['Fermented foods', 'Sewage treatment', 'Biofertilisers'],
    'Biotechnology: Principles and Processes': [
      'Recombinant DNA concepts',
      'Restriction enzymes',
      'Cloning vectors',
    ],
    'Biotechnology and its Applications': [
      'Medical applications',
      'Genetically modified crops',
      'Ethical issues',
    ],
    'Organisms and Populations': ['Population attributes', 'Population growth', 'Population interactions'],
    Ecosystem: ['Productivity', 'Decomposition', 'Energy flow'],
    'Biodiversity and Conservation': [
      'Patterns of biodiversity',
      'Biodiversity loss',
      'Conservation strategies',
    ],
  },
} satisfies Record<string, Record<string, string[]>>;

type Subject = keyof typeof curriculum;
const subjects = Object.keys(curriculum) as Subject[];
const normalise = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const subjectAliases: Record<string, Subject> = {
  physics: 'Physics',
  phy: 'Physics',
  chemistry: 'Chemistry',
  chem: 'Chemistry',
  mathematics: 'Mathematics',
  maths: 'Mathematics',
  math: 'Mathematics',
  biology: 'Biology',
  bio: 'Biology',
};
const chapterAliases: Record<string, string> = {
  rayoptics: 'Ray Optics and Optical Instruments',
  semiconductorelectronics: 'Semiconductor Electronics: Materials, Devices and Simple Circuits',
  applicationsofderivatives: 'Application of Derivatives',
};

export function suggestionsFor(book: Book, kind: Kind, parentId: string | null): string[] {
  const parent = book.nodes.find((n) => n.id === parentId);
  const subject = kind === 'topic' ? book.nodes.find((n) => n.id === parent?.parent_id) : parent;
  const name = subjectAliases[normalise(subject?.title ?? '')];
  let suggestions: string[] = [];
  if (kind === 'subject') suggestions = subjects;
  else if (name) {
    const chapters: Record<string, string[]> = curriculum[name];
    if (kind === 'chapter') suggestions = Object.keys(chapters);
    else if (parent?.kind === 'chapter') {
      const key = normalise(parent.title);
      const chapter = Object.keys(chapters).find(
        (title) => normalise(title) === normalise(chapterAliases[key] ?? key),
      );
      if (chapter) suggestions = chapters[chapter];
    }
  }
  const existing = new Set(
    book.nodes.filter((n) => n.kind === kind && n.parent_id === parentId).map((n) => normalise(n.title)),
  );
  return suggestions.filter((title) => !existing.has(normalise(title)));
}
