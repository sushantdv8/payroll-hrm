// Automatic lay-off (HR requirement): the company declares a lay-off for a department for a period (Transaction > Lay-Off > Rules). In that period an employee of the department who does not come
// (no punch, no time entered, no leave or on-duty mark) is marked LO by itself whenever the attendance is worked out; one who comes to work is not.
export type LayoffRule={id:string;department:string;from:string;to:string;note:string;createdAt:string;by:string};
export const layoffDays=(rules:LayoffRule[],department:string,month:string):Set<number>=>{
 const days=new Set<number>(),n=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate();
 for(const r of rules){if(r.department!==department)continue;for(let d=1;d<=n;d++){const date=`${month}-${String(d).padStart(2,'0')}`;if(date>=r.from&&date<=r.to)days.add(d);}}
 return days;
};