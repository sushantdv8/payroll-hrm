// Minimum wages by class of work, "as per MW notification of Jharkhand Apr 2026" (the HR team's Min wage.docx). A wage below the lowest figure of its class is below the statutory minimum.
// Clerical posts have no range in the document, so they are listed but not checked.
export type WageClass={name:string;min:number|null;max:number|null;jobs:string[]};
export const MIN_WAGE_SOURCE='MW notification of Jharkhand, April 2026';
export const MIN_WAGE_CLASSES:WageClass[]=[
 {name:'Unskilled',min:12155,max:12755,jobs:['Bell woman','Chowkidar','Handleman','Electrical','Store','Laborer (Garden)','Peon','Sweeper','Trolley Man','Watchman','Attendant','Grass Cutter','Gate Man','Sticker man','Thread Cutter','Folder','Tag man','Production Line Loader','Initial Passer','Measurement Passer','Passer']},
 {name:'Semi Skilled',min:12756,max:16816,jobs:['Security Guard (without arms)','Assistant','Gate Keeper','Runner','Helper (Assisstant)','Assistant Tailor','Night Guard','Attendance Keeper','Assistant wireman','Mali (Head)','Boilerman','Trolley man (Head Motor)','Recutter','Layerman','Helper (Dispatch)','Production Assistant Supervisor','Pressman']},
 {name:'Skilled',min:16817,max:19390,jobs:['Booking Clerk','Driver','Electrician (Grade II, Class II & Class III)','Sewing Operator','Cutting Operator','Line Man','Shift in charge','Tailors','Boiler Man (Grade II & III)','Security Guard (with arms)','Mechanical Assistant','Line Man (Grade II & III)','Colour washing man','Electrician (Assistant)','Nurse','Assistant Mechanic','Assistant Electrician','Operator']},
 {name:'Clerical',min:null,max:null,jobs:['Store clerk','Store issuer','store keeper','Time Keeper','Typist','Assistant senior','Quality Checker','Packer','Checker']},
 {name:'Highly Skilled',min:19391,max:null,jobs:['Mechanic']},
];
const words=(v:string)=>v.toLowerCase().replace(/\([^)]*\)/g,' ').replace(/[^a-z0-9 ]+/g,' ').split(/\s+/).filter(Boolean).map(w=>w.length>3&&w.endsWith('s')?w.slice(0,-1):w);
const key=(v:string)=>words(v).join(' ');
// The class of a designation: an exact match of the name first, then the posts that start with it (HELPER -> Helper (Assisstant)).
export function wageClassOf(designation:string):WageClass|null{
 const d=key(designation);if(!d)return null;
 for(const c of MIN_WAGE_CLASSES)if(c.jobs.some(j=>key(j)===d))return c;
 if(d.length>=4)for(const c of MIN_WAGE_CLASSES)if(c.jobs.some(j=>{const k=key(j);return k.startsWith(d+' ')||k.startsWith(d);}))return c;
 return null;
}