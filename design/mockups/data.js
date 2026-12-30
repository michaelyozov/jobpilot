// Real public postings, read 30 December 2026 from coawp.com (CC BY 4.0) and SimplifyJobs.
// How well each one "matches" is written for an invented student. g: match, t: only the title was read.
const J = (id, co, title, place, len, posted, m, o = {}) => ({ id, co, title, place, len, posted, m, ...o });
const LOGOS = new Set([2,3,5,6,8,9,10,11,12,13,14,15,16,17,18,19,20,21,25,26,28,29,30,31,32]);
const JOBS = [
 J(27,'Scotiabank','Canadian Banking, Technology & Analysis Co-op','Toronto','4 months','Dec 13','good',{closes:'Jan 15',about:'Find the data a banking team needs, analyze it and turn it into a case for what to do next.',why:['Asks for SQL and Python, and you have used both','May to August fits your term'],gap:['Power BI is not on your resume'],url:'https://jobs.scotiabank.com/'}),
 J(32,'Ontario Energy Board','Information Technology Co-op','Toronto','8 months','Dec 1','ok',{closes:'Jan 15',pay:'$25 to $28 an hour',about:'Help run Microsoft 365 and Azure for a public regulator.',why:['Your help desk job is close to this work'],gap:['Azure and Power Apps are not on your resume'],url:'https://careers.oeb.ca/'}),
 J(12,'Klick Health','Associate Data Solutions Consultant Intern','Toronto','4 months','Dec 1','ok',{closes:'Jan 31',about:'Build data and machine learning work for health companies, May 4 to August 31.',why:['Asks for Python with pandas and scikit-learn, which BusWatch uses','Wants strong SQL'],gap:['They want someone graduating by August 2027'],url:'https://jobs.smartrecruiters.com/Klick1/744000164669430-associate-data-solutions-consultant-summer-2027'}),
 J(31,'Autodesk','Software Developer Intern','Toronto','4 months','Dec 25','good',{about:'Join one of several teams in Canada and ship features, services or developer tools. May 3 to August 20.',why:['Third year computer science is what they ask for','StudyMatch shows a web app with tests','16 weeks fits your term'],gap:[],url:'https://autodesk.eightfold.ai/careers/job/1443153772173'}),
 J(10,'Steel','Software Engineer Intern','Toronto',null,'Nov 15','good',{about:'Work on open source browser tools for AI apps with a small team that ships fast.',why:['You have built an API and a web app','Your code is public on GitHub'],gap:['Length is not stated, so ask'],url:'https://jobs.ashbyhq.com/steel/5fbdbebf-ddb2-4264-a941-3ab6d475208c'}),
 J(3,'Waabi','Safety Methodologies Co-op','Toronto','4 months','Sep 9','good',{pay:'$41 to $53 an hour',about:'Use simulator and road data to measure how safe self-driving trucks are.',why:['Asks for Python, pandas and NumPy','Your statistics courses cover regression and testing'],gap:['No work with very large datasets yet'],url:'https://jobs.lever.co/waabi/480d9d41-33d0-429a-8883-7f9ec305a30f'}),
 J(9,'Rivian and VW Group Technologies','Data Engineering Intern, AI & Analytics','Toronto','7 months','Dec 2','good',{about:'Build data pipelines for connected vehicles, May 17 to December 17.',why:['Needs Python and SQL, and you have both'],gap:['Runs into the fall term'],url:'https://jobs.ashbyhq.com/rivianvw.tech/324b1009-ee8c-4d29-a347-b92db6795083'}),
 J(13,'Turner & Townsend','Digital Co-op','Toronto','8 months','Dec 29','ok',{pay:'$20 to $28 an hour',about:'Build dashboards and clean up project data for large construction jobs.',why:['Data cleaning is what you did in BusWatch'],gap:['Runs into the fall term'],url:'https://jobs.smartrecruiters.com/TurnerTownsend/744000169267954-digital-co-op-intern'}),
 J(8,'Sony Interactive Entertainment','Software Developer in Test Co-op','Waterloo','12 or 16 months','Oct 23','ok',{pay:'From $27.50 an hour',about:'Write and automate tests for PlayStation web apps.',why:['JavaScript, Python and Git all match'],gap:['A year or longer','Written for University of Toronto PEY students'],url:'https://job-boards.greenhouse.io/waterloocoop/jobs/6230308004'}),
 J(2,'Kepler Communications','Guidance, Navigation and Control Software Intern','Toronto','8 months','Dec 23','ok',{pay:'From $29.75 an hour',about:'Write and test software that points satellites.',why:['Python, Linux and Git match'],gap:['C++ is not on your resume'],url:'https://jobs.lever.co/kepler/0cfe3ce0-5f42-4e77-9c3f-c51146628307'}),
 J(16,'RBC','Software Developer Co-op','Toronto','4 or 8 months','Dec 14','good',{t:1,url:'https://rbc.wd3.myworkdayjobs.com/'}),
 J(17,'BMO','Junior Software Developer Co-op','Toronto','8 months','Nov 30','good',{t:1,url:'https://bmo.wd3.myworkdayjobs.com/'}),
 J(18,'OMERS','Full-Stack Developer Intern','Toronto','4 months','Dec 29','good',{t:1,url:'https://omers.wd3.myworkdayjobs.com/'}),
 J(20,'Proofpoint','Software Engineer Co-op','Toronto','6 months','Dec 6','good',{t:1,unsure:1,url:'https://proofpoint.wd5.myworkdayjobs.com/'}),
 J(25,'IBM','Microsoft Agentic AI Engineer Intern','Toronto',null,'Dec 25','ok',{t:1,url:'https://careers.ibm.com/en_US/careers/JobDetail?jobId=148595'}),
 J(23,'Sun Life','Data Analyst Intern','Waterloo','8 months','Dec 21','ok',{t:1,url:'https://sunlife.wd3.myworkdayjobs.com/'}),
 J(21,'SOTI','Software Developer Intern, DevOps','Mississauga','12 months','Dec 23','ok',{t:1,url:'https://soti.wd3.myworkdayjobs.com/'}),
 J(22,'NVIDIA','Software Engineering Intern, AI Inference Systems','Toronto',null,'Dec 1','weak',{t:1,url:'https://nvidia.wd5.myworkdayjobs.com/'}),
 J(24,'Hydro Ottawa','Digital Transformation Intern','Ottawa','4 months','Dec 13','weak',{t:1,url:'https://hydroottawa.wd3.myworkdayjobs.com/'}),
 J(28,'Deloitte','Technology Analyst Co-op','Toronto','4 or 8 months','Dec 13','ok',{about:'Hybrid role on the internal technology team, in Toronto or Montreal.',why:['4 months is an option'],gap:['The posting says little about the actual work'],url:'https://careers.deloitte.ca/'}),
 J(29,'Celestica','Engineering AI Development Intern','Toronto','16 months','Dec 23','weak',{pay:'$23 to $30 an hour',about:'Build and look after AI tools for engineering teams.',why:['Python work with AI tools'],gap:['16 months, and you want 8 at most'],url:'https://careers.celestica.com/'}),
 J(26,'Qualcomm','Embedded Software Engineering Intern','Markham','16 months','Nov 29','weak',{about:'Software that runs close to the chip.',why:['Computer science students can apply'],gap:['16 months, and you want 8 at most','No embedded work on your resume'],url:'https://careers.qualcomm.com/careers/job/446722433802'}),
 J(14,'Superhuman','Machine Learning Research Intern','Toronto',null,'Dec 16','weak',{pay:'$55 to $72 an hour',about:'Research on telling AI writing from human writing.',why:['Strong undergraduates can apply'],gap:['They prefer people close to finishing a PhD'],url:'https://jobs.ashbyhq.com/'}),
 J(5,'Georgian','AI/ML Engineer Intern','Toronto',null,'Jul 14','weak',{about:'Applied AI work with the companies this investor backs.',why:['Python and scikit-learn match'],gap:['Asks for a Master’s or PhD student'],url:'https://jobs.ashbyhq.com/georgian/2ae71a4b-dd9d-4068-8ef2-81351ee74cab'}),
 J(15,'Stripe','Product Design Intern','Toronto','4 months','Nov 5','weak',{about:'Design product features from first idea to release.',why:['4 months fits your term'],gap:['Asks for a design degree'],url:'https://stripe.com/jobs/search?gh_jid=8332683'}),
];
// Sample applications by the invented student. The postings are real, the progress is not.
const APPS = [
 { ...J(1,'DoorDash','Software Engineer Intern','Toronto','3 months'), stage:'interview', on:'Nov 18', next:'Interview on Jan 6, 2:00' },
 { ...J(19,'Capital One','Full Stack Software Engineer Intern','Toronto',null), stage:'test', on:'Dec 14', next:'Finish the coding test by Jan 4', need:'Test due Jan 4', act:'Done with the test' },
 { ...J(7,'Tenstorrent','AI Software Intern','Toronto',null), stage:'applied', on:'Dec 2', mail:'test', need:'An email looks like a test invite', act:'Move to Test' },
 { ...J(6,'Veeda AI','Software Engineering Intern','Toronto',null), stage:'applied', on:'Dec 18', need:'No reply in 12 days', act:'I followed up' },
 { ...J(4,'ShyftLabs','AI Engineer Intern','Toronto',null), stage:'applied', on:'Dec 27' },
 { ...J(30,'Google','Software Developer Intern','Toronto',null), stage:'applied', on:'Dec 28' },
 { ...J(11,'AutoTrader.ca','IT Support Co-op','Toronto','6 months'), stage:'no', on:'Nov 20' },
];
const STAGES = [['applied','Applied'],['test','Test'],['interview','Interview'],['offer','Offer'],['no','Not this time']];
const RESUME = { name:'Sam Okoro', contact:'Toronto, ON  ·  sam.okoro@example.com  ·  416-555-0142  ·  github.com/example',
 parts:[
 ['Education',[{ t:'BSc Computer Science, third year', o:'Northlake University', d:'2024 to 2028', b:['Courses: Data Structures, Databases, Statistics, Software Design'] }]],
 ['Projects',[{ t:'BusWatch', o:'Personal project', d:'2026', b:['Built a Python tool that predicts bus delays from public transit data','Cleaned the data with pandas and trained a scikit-learn model'] },{ t:'StudyMatch', o:'Course team of four', d:'2025', b:['Wrote the React screens and the Node API for a study group finder','Added tests that run on every change'] }]],
 ['Experience',[{ t:'Help Desk Assistant', o:'Northlake University Library', d:'2025 to now', b:['Help students and staff with laptops, printing and accounts','Wrote the guide new assistants use'] }]],
 ['Skills',[{ b:['Python, SQL, TypeScript, Java','React, Node, pandas, scikit-learn, Git, Linux'] }]] ] };
// What the student checks: new wording beside their own line.
const LINES = [
 ['Built a Python tool that predicts bus delays from public transit data',null],
 ['Used pandas to clean public transit data, then trained a scikit-learn model on it','Cleaned the data with pandas and trained a scikit-learn model'],
 ['Built the Node API and React screens for a study group finder in a team of four','Wrote the React screens and the Node API for a study group finder'],
 ['Added automated tests that run on every change','Added tests that run on every change'],
 ['Help students and staff with laptops, printing and accounts',null],
];
const ANSWERS = [['Can you work in Canada without sponsorship?','Yes'],['Earliest start date','May 3, 2027'],['Willing to relocate?','Left for you']];
