/** Skills and tools posts ask for, with the other names people use. One list, used for both jobs and resumes. */
const LIST: [group: string, names: string][] = [
  [
    'Languages',
    'Python|JavaScript/JS|TypeScript/TS|Java|C++/CPP|C#/.NET|C|Go/Golang|R|Rust|Kotlin|Swift|Ruby|PHP|Scala|MATLAB|SQL|HTML/HTML5|CSS/CSS3|Bash/shell scripting|VBA|Perl|Assembly|VHDL|Verilog/SystemVerilog',
  ],
  [
    'Web',
    'React/React.js/ReactJS|Angular|Vue/Vue.js|Node.js/NodeJS|Next.js|Express|Django|Flask|FastAPI|Spring/Spring Boot|Ruby on Rails|REST/RESTful/REST API/REST APIs|GraphQL',
  ],
  [
    'Data',
    'PostgreSQL/Postgres|MySQL|MongoDB|NoSQL|Redis|Snowflake|Databricks|Spark/PySpark|Hadoop|Kafka|Airflow|dbt|Tableau|Power BI/PowerBI|Looker|pandas|NumPy|scikit-learn/sklearn|PyTorch|TensorFlow|ETL|data visualization/data visualisation|data analysis/data analytics|statistics/statistical analysis|machine learning/ML|deep learning|natural language processing/NLP|computer vision|large language models/LLM/LLMs',
  ],
  [
    'Cloud and tools',
    'AWS/Amazon Web Services|Azure|GCP/Google Cloud|Docker|Kubernetes/K8s|Terraform|Ansible|Jenkins|CI/CD/continuous integration|Git/GitHub/GitLab|Linux/Unix|Jira|Confluence|ServiceNow|Agile/Scrum|unit testing/unit tests|test automation/automated testing|Selenium|Postman|Active Directory|networking/TCP/IP|cybersecurity/information security',
  ],
  [
    'Hardware',
    'embedded systems/embedded software|firmware|FPGA|PCB/PCB design|Arduino|Raspberry Pi|ROS/ROS2|PLC/PLCs|Bluetooth/BLE|oscilloscope/oscilloscopes|soldering|Altium|LabVIEW|Simulink|AutoCAD|SolidWorks|Revit|CATIA|Civil 3D|ArcGIS/GIS|CAD',
  ],
  [
    'Business',
    'Excel/Microsoft Excel|PowerPoint|Microsoft Office/MS Office/Microsoft 365/Office 365|Google Workspace/Google Sheets|SharePoint|SAP|Salesforce|QuickBooks|Bloomberg|financial modelling/financial modeling|accounting|financial analysis|forecasting|auditing|project management|market research|SEO|Google Analytics|copywriting|social media|event planning|customer service|bookkeeping|supply chain|procurement',
  ],
  [
    'Design',
    'Figma|Adobe Creative Suite/Adobe Creative Cloud|Photoshop|Illustrator|InDesign|Canva|user research|prototyping|wireframing/wireframes|usability testing|accessibility/WCAG|video editing/Premiere Pro',
  ],
  ['Languages spoken', 'French|Mandarin|Spanish|bilingual'],
  [
    'Practical',
    "driver's license/driver's licence/G2 licence|WHMIS|first aid|CPR|forklift|lab techniques/laboratory techniques|titration|PCR|cell culture",
  ],
];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Ordinary words or single letters. They count only when written the way the skill is. */
const EXACT = new Set([
  'C',
  'R',
  'Go',
  'Swift',
  'Rust',
  'Express',
  'Spring',
  'Spark',
  'Excel',
  'Flask',
  'Assembly',
  'REST',
  'SAP',
  'ROS',
  'Ruby',
  'Looker',
  'Confluence',
  'Scala',
  'Canva',
  'CATIA',
  'ML',
  'JS',
  'TS',
  'GIS',
  'PCR',
  'Illustrator',
  'Unix',
  'Bloomberg',
  'Agile',
]);
const KEEP = ['CI/CD', 'TCP/IP'];
interface Skill {
  name: string;
  group: string;
  test: RegExp[];
}
export const SKILLS: Skill[] = LIST.flatMap(([group, all]) =>
  all.split('|').map((entry) => {
    let rest = entry;
    const names: string[] = [];
    for (const k of KEEP)
      if (rest.includes(k)) {
        names.push(k);
        rest = rest.replace(k, '');
      }
    const plain = rest.split('/').filter(Boolean),
      first = entry.startsWith(names[0] ?? '\0') ? names[0]! : plain[0]!;
    return {
      name: first,
      group,
      test: [...names, ...plain].map(
        (n) =>
          new RegExp(
            `(?<![\\p{L}\\p{N}&'’.#+-])${esc(n)}${n === 'Go' ? '(?!\\s+(?:to|above|beyond|the|for|on|out)\\b)' : ''}${/^[A-Z]$/.test(n) ? "(?![\\p{L}\\p{N}+#&'’.-])" : '(?![\\p{L}\\p{N}+#])'}`,
            EXACT.has(n) ? 'u' : 'iu',
          ),
      ),
    };
  }),
);
/** Money, not drawing software: "$25 CAD", "CAD $53" and "20-30 CAD/hr". */
const DOLLARS = /\bCAD\s?\$|\$\s?[\d.,]+k?\s?CAD\b|\d\s?CAD\b|\bCAD\s?(?=\d)|\bCAD\s?(?=\/|per\b)/g;
/** "GitHub projects you can point to" asks for work to look at, not for knowing Git. */
const SHOWN = /\bGitHub (?=projects?\b|profile\b|portfolio\b|account\b|link\b|page\b)/gi;
const spaces = (m: string) => ' '.repeat(m.length);
const clean = (text: string) => (text.includes('CAD') ? text.replace(DOLLARS, spaces) : text).replace(SHOWN, spaces);
/** The words "R&D" and "C-suite" aren't languages, and "excel in school" isn't software. */
export function skillsIn(text: string): string[] {
  const t = clean(text);
  return SKILLS.filter((s) => s.test.some((re) => re.test(t))).map((s) => s.name);
}
const EVERYWHERE = new Map(
  SKILLS.map((s) => [s.name, s.test.map((re) => new RegExp(re.source, `g${re.flags}`))] as const),
);
/** Every place these skills are named. A name inside a longer one doesn't count twice. */
export function skillsAt(text: string, names: Iterable<string>): { name: string; at: number; end: number }[] {
  const t = clean(text),
    all = [...names]
      .flatMap((name) =>
        (EVERYWHERE.get(name) ?? []).flatMap((re) =>
          [...t.matchAll(re)].map((m) => ({ name, at: m.index, end: m.index + m[0].length })),
        ),
      )
      .sort((a, b) => a.at - b.at || b.end - a.end);
  return all.filter((x, i) => !all.slice(0, i).some((y) => y.end >= x.end));
}
export const skillGroup = (name: string): string => SKILLS.find((s) => s.name === name)?.group ?? 'Other';
