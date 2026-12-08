// Typing Hindi with English letters ("ram kumar" -> "राम कुमार"): the word list of common names / HR words first, then a phonetic
// conversion that makes the likely spellings (short / long vowels, halant / anusvara, dental / retroflex) as suggestions.
// The word as typed (English) is always the last suggestion, so a word can be kept in English.

// common words: the first spelling is the one used when the word is finished with a space
const WORDS:Record<string,string[]>={
 // names and surnames
 ram:['राम'],shyam:['श्याम'],sita:['सीता'],geeta:['गीता'],gita:['गीता'],radha:['राधा'],krishna:['कृष्णा','कृष्ण'],kumar:['कुमार'],kumari:['कुमारी'],singh:['सिंह'],sharma:['शर्मा'],verma:['वर्मा'],gupta:['गुप्ता'],yadav:['यादव'],pandey:['पांडेय','पांडे'],mishra:['मिश्रा'],tiwari:['तिवारी'],dubey:['दुबे'],chauhan:['चौहान'],thakur:['ठाकुर'],jain:['जैन'],agarwal:['अग्रवाल'],bansal:['बंसल'],saxena:['सक्सेना'],rathore:['राठौर'],rajput:['राजपूत'],devi:['देवी'],lal:['लाल'],prasad:['प्रसाद'],chand:['चंद','चांद'],chandra:['चंद्र'],nath:['नाथ'],das:['दास'],ahmad:['अहमद'],khan:['खान'],ali:['अली'],mohammad:['मोहम्मद'],mohd:['मोहम्मद'],hussain:['हुसैन'],
 sunil:['सुनील'],anil:['अनिल'],amit:['अमित'],ajay:['अजय'],vijay:['विजय'],sanjay:['संजय'],sanjeev:['संजीव'],rajesh:['राजेश'],ramesh:['रमेश'],suresh:['सुरेश'],mahesh:['महेश'],dinesh:['दिनेश'],mukesh:['मुकेश'],rakesh:['राकेश'],naresh:['नरेश'],ashok:['अशोक'],manoj:['मनोज'],pankaj:['पंकज'],deepak:['दीपक'],rahul:['राहुल'],rohit:['रोहित'],mohit:['मोहित'],sumit:['सुमित'],nitin:['नितिन'],vishal:['विशाल'],vikas:['विकास'],vinod:['विनोद'],vivek:['विवेक'],pradeep:['प्रदीप'],pushpendra:['पुष्पेंद्र'],satish:['सतीश'],shailendra:['शैलेन्द्र','शैलेंद्र'],shiv:['शिव'],shankar:['शंकर'],ganesh:['गणेश'],hari:['हरि','हरी'],om:['ओम'],manish:['मनीष'],kamal:['कमल'],dev:['देव'],yash:['यश'],umesh:['उमेश'],vakil:['वकील'],anubhav:['अनुभव'],yashpal:['यशपाल'],jay:['जय'],jai:['जय'],saurav:['सौरव'],saurabh:['सौरभ'],sandeep:['संदीप'],surendra:['सुरेंद्र'],mahendra:['महेंद्र'],rajendra:['राजेंद्र'],narendra:['नरेंद्र'],jitendra:['जितेंद्र'],dharmendra:['धर्मेंद्र'],bhupendra:['भूपेंद्र'],kaushal:['कौशल'],anurag:['अनुराग'],rajkumar:['राजकुमार'],banwari:['बनवारी'],vansh:['वंश'],arya:['आर्य'],
 priya:['प्रिया'],pooja:['पूजा'],puja:['पूजा'],neha:['नेहा'],nisha:['निशा'],sapna:['सपना'],sunita:['सुनीता'],anita:['अनीता'],kavita:['कविता'],savita:['सविता'],rekha:['रेखा'],seema:['सीमा'],reena:['रीना'],meena:['मीना'],kiran:['किरण'],anju:['अंजू'],manju:['मंजू'],babita:['बबीता'],kajal:['काजल'],priyanka:['प्रियंका'],dolly:['डॉली'],supriya:['सुप्रिया'],laxmi:['लक्ष्मी'],lakshmi:['लक्ष्मी'],karishma:['करिश्मा'],shama:['शमा'],sakshi:['साक्षी'],tanishka:['तनिष्का'],deeksha:['दीक्षा'],naina:['नैना'],anupriya:['अनुप्रिया'],rajeshwari:['राजेश्वरी'],
 // places
 agra:['आगरा'],ranchi:['रांची'],delhi:['दिल्ली'],mathura:['मथुरा'],uttar:['उत्तर'],pradesh:['प्रदेश'],india:['भारत','इंडिया'],ormanjhi:['ओरमांझी'],kulhi:['कुल्ही'],shastripuram:['शास्त्रीपुरम'],sikandra:['सिकंदरा'],jharkhand:['झारखंड'],
 // company and letters
 kishor:['किशोर'],export:['एक्सपोर्ट'],exports:['एक्सपोर्ट्स'],company:['कंपनी'],office:['ऑफिस','कार्यालय'],karyalay:['कार्यालय'],manager:['मैनेजर'],handover:['हैंडओवर'],sample:['सैंपल'],samples:['सैंपल्स'],document:['दस्तावेज','डॉक्यूमेंट'],documents:['दस्तावेज'],karya:['कार्य'],karmchari:['कर्मचारी'],mazdoor:['मजदूर'],pramukh:['प्रमुख'],prabandhan:['प्रबंधन'],prabandhak:['प्रबंधक'],anupasthit:['अनुपस्थित'],upasthit:['उपस्थित'],upasthiti:['उपस्थिति'],anushasan:['अनुशासन'],anushasanheenta:['अनुशासनहीनता'],chetavani:['चेतावनी'],patra:['पत्र'],vishay:['विषय'],sewa:['सेवा'],seva:['सेवा'],suchna:['सूचना'],swikriti:['स्वीकृति'],sthayi:['स्थायी'],pata:['पता'],mobile:['मोबाइल'],phone:['फोन'],email:['ईमेल'],
 vetan:['वेतन'],tankhwah:['तनख्वाह'],paisa:['पैसा'],rupaye:['रुपये'],rupay:['रुपये'],rupya:['रुपया'],chhutti:['छुट्टी'],avkash:['अवकाश'],naukri:['नौकरी'],niyukti:['नियुक्ति'],padh:['पद'],pad:['पद'],vibhag:['विभाग'],shakha:['शाखा'],sansthan:['संस्थान'],sampatti:['संपत्ति'],jimmedari:['जिम्मेदारी'],jimmedar:['जिम्मेदार'],laparwahi:['लापरवाही'],dandatmak:['दंडात्मक'],karyavahi:['कार्यवाही'],spashtikaran:['स्पष्टीकरण'],samapti:['समाप्ति'],
 // everyday words
 aap:['आप'],aapka:['आपका'],aapke:['आपके'],aapki:['आपकी'],aapko:['आपको'],hum:['हम'],ham:['हम'],hamara:['हमारा'],hamari:['हमारी'],mera:['मेरा'],meri:['मेरी'],tum:['तुम'],ye:['ये','यह'],yeh:['यह','ये'],wo:['वो','वह'],vo:['वो','वह'],woh:['वह','वो'],is:['इस'],us:['उस'],isse:['इससे'],usse:['उससे'],
 kya:['क्या'],kyon:['क्यों'],kyu:['क्यों'],kyun:['क्यों'],kaun:['कौन'],kab:['कब'],kahan:['कहाँ','कहां'],kaise:['कैसे'],kitna:['कितना'],kitne:['कितने'],kuch:['कुछ'],koi:['कोई'],sab:['सब'],sabhi:['सभी'],har:['हर'],ek:['एक'],do:['दो'],teen:['तीन'],char:['चार'],paanch:['पांच'],panch:['पांच'],chhe:['छह'],saat:['सात'],aath:['आठ'],nau:['नौ'],bhai:['भाई'],behan:['बहन'],beta:['बेटा'],beti:['बेटी'],school:['स्कूल'],vishnu:['विष्णु'],suraj:['सूरज'],tarun:['तरुण'],prem:['प्रेम'],ganga:['गंगा'],pyar:['प्यार'],vyakti:['व्यक्ति'],kitab:['किताब'],daftar:['दफ्तर'],
 hai:['है'],hain:['हैं'],tha:['था'],thi:['थी'],the:['थे'],ho:['हो'],hota:['होता'],hoti:['होती'],hote:['होते'],hua:['हुआ'],hui:['हुई'],hue:['हुए'],rahe:['रहे'],raha:['रहा'],rahi:['रही'],ka:['का'],ki:['की'],ke:['के'],ko:['को'],se:['से'],me:['में'],mein:['में'],main:['मैं','में'],par:['पर'],pe:['पे','पर'],aur:['और'],ya:['या'],lekin:['लेकिन'],magar:['मगर'],kintu:['किंतु'],parantu:['परंतु'],atah:['अतः'],yadi:['यदि'],to:['तो'],hi:['ही'],bhi:['भी'],nahi:['नहीं'],nahin:['नहीं'],na:['न'],mat:['मत'],jo:['जो'],jab:['जब'],tab:['तब'],tak:['तक'],bina:['बिना'],saath:['साथ'],sath:['साथ'],liye:['लिए'],lie:['लिए'],dwara:['द्वारा'],dvara:['द्वारा'],anusar:['अनुसार'],sambandh:['संबंध'],sambandhit:['संबंधित'],vishesh:['विशेष'],mahatvapurn:['महत्वपूर्ण'],gambhir:['गंभीर'],antim:['अंतिम'],turant:['तुरंत'],kripya:['कृपया'],dhanyavad:['धन्यवाद'],shukriya:['शुक्रिया'],namaste:['नमस्ते'],
 dinank:['दिनांक'],tarikh:['तारीख'],din:['दिन'],mahina:['महीना'],saal:['साल'],varsh:['वर्ष'],samay:['समय'],ghanta:['घंटा'],ghante:['घंटे'],minute:['मिनट'],
 karna:['करना'],kare:['करें'],kiya:['किया'],kiye:['किए'],kijiye:['कीजिए'],dijiye:['दीजिए'],jana:['जाना'],aana:['आना'],aaya:['आया'],aayi:['आई'],gaya:['गया'],gayi:['गई'],hona:['होना'],lena:['लेना'],dena:['देना'],milna:['मिलना'],batana:['बताना'],bataya:['बताया'],chahiye:['चाहिए'],sakta:['सकता'],sakti:['सकती'],sakte:['सकते'],kaam:['काम'],naam:['नाम'],pita:['पिता'],putra:['पुत्र'],putri:['पुत्री'],pati:['पति'],patni:['पत्नी'],shri:['श्री'],shrimati:['श्रीमती'],kumaari:['कुमारी'],sri:['श्री'],
};
const learnKey='hindi-learned';
const learned=():Record<string,string>=>{try{return JSON.parse(localStorage.getItem(learnKey)||'{}')||{};}catch{return {};}};
export function learnChoice(word:string,choice:string){const w=word.toLowerCase();try{const l=learned();l[w]=choice;localStorage.setItem(learnKey,JSON.stringify(l));}catch{/* private window */}}

const HAL='्';
type Opt={long:boolean;nasal:boolean;retro:boolean;sh:boolean};
const C3:Record<string,string>={chh:'छ',ksh:'क्ष'};
const C2:Record<string,string>={kh:'ख',gh:'घ',ch:'च',jh:'झ',th:'थ',dh:'ध',ph:'फ',bh:'भ',sh:'श',gy:'ज्ञ'};
const C1:Record<string,string>={k:'क',g:'ग',c:'क',j:'ज',t:'त',d:'द',n:'न',p:'प',b:'ब',m:'म',y:'य',r:'र',l:'ल',v:'व',w:'व',s:'स',h:'ह',f:'फ',z:'ज',q:'क',x:'क्स'};
const RETRO:Record<string,string>={t:'ट',th:'ठ',d:'ड',dh:'ढ'};
const V2:Record<string,[string,string]>={aa:['आ','ा'],ai:['ऐ','ै'],au:['औ','ौ'],ee:['ई','ी'],ei:['ऐ','ै'],ii:['ई','ी'],oo:['ऊ','ू'],ou:['औ','ौ'],uu:['ऊ','ू']};
const V1:Record<string,[string,string]>={a:['अ',''],e:['ए','े'],i:['इ','ि'],o:['ओ','ो'],u:['उ','ु']};

function phonetic(word:string,opt:Opt):string{
 let out='',prevCons='',i=0;const n=word.length;
 while(i<n){
  const s3=word.slice(i,i+3),s2=word.slice(i,i+2),s1=word[i];
  let cons='',len=0,key='';
  if(C3[s3]){cons=C3[s3];len=3;key=s3;}else if(C2[s2]){cons=C2[s2];len=2;key=s2;}else if(C1[s1]){cons=C1[s1];len=1;key=s1;}
  if(cons){
   if(opt.retro&&RETRO[key])cons=RETRO[key];
   if(opt.sh&&(key==='s'||key==='sh'))cons=key==='s'?'श':'ष';
   if(prevCons){
    if(opt.nasal&&(prevCons==='न'||prevCons==='म')&&out.endsWith(prevCons)){out=out.slice(0,-1)+'ं';}
    else out+=HAL;
   }
   out+=cons;prevCons=cons;i+=len;continue;}
  const v2=V2[s2];const v1=V1[s1];
  if(v2||v1){
   const vowel=v2||v1;const l=v2?2:1;const atEnd=i+l>=n;
   if(prevCons){
    let m=vowel[1];
    if(!v2&&s1==='a')m=atEnd||opt.long?'ा':'';
    else if(!v2&&s1==='i'&&atEnd&&i>0)m=opt.long?'ि':'ी';
    out+=m;
   }else out+=vowel[0];
   prevCons='';i+=l;continue;}
  out+=s1;prevCons='';i++;}
 return out;
}

// the suggestions for one typed word (best first); the typed word itself is the last one
export function suggest(typed:string):string[]{
 const word=typed.toLowerCase();if(!/^[a-z]+$/.test(word))return [typed];
 const out:string[]=[];const add=(x:string|undefined)=>{if(x&&!out.includes(x))out.push(x);};
 add(learned()[word]);
 for(const x of WORDS[word]||[])add(x);
 const base:Opt={long:false,nasal:false,retro:false,sh:false};
 // n / m before a consonant is written as a dot (हिंदी) more often than as a half letter (हिन्दी), so that spelling comes first
 for(const o of [{...base,nasal:true},base,{...base,long:true,nasal:true},{...base,long:true},{...base,retro:true,nasal:true},{...base,sh:true,nasal:true},{...base,long:true,retro:true}])add(phonetic(word,o));
 const list=out.slice(0,5);if(!list.includes(typed))list.push(typed);
 return list;
}
export const topChoice=(typed:string)=>suggest(typed)[0];
