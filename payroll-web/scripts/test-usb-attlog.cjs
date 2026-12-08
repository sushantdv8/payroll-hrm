// Punch files from a machine's USB drive (lib/usb-attlog.ts): reading, refusing other files, leaving out impossible dates, not storing a punch twice.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const lib=path.join(__dirname,'../lib'),{parseAttlog,serialOf,freshPunches,usbMachineName}=require(lib+'/usb-attlog.ts');
let count=0;const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};
const NOW=Date.parse('2026-10-31T12:00:00Z');
// lines as the machines write them: the user ID padded with spaces, tab separated, CRLF
const sample=['            9419\t2026-10-01 02:17:37\t1\t0\t1\t0','            9419\t2026-10-01 02:17:45\t1\t1\t1\t0','             6139\t2026-10-01 02:20:18\t1\t1\t1\t0','12088\t2026-10-31 10:15:11\t1\t0\t1\t0'].join('\r\n')+'\r\n';

test('Serial number from the file name',()=>{
 assert.equal(serialOf('AEXY210960047_attlog.dat'),'AEXY210960047');assert.equal(serialOf('tfdb244701418_attlog.dat'),'TFDB244701418');assert.equal(serialOf('C:\\Users\\x\\Downloads\\AEXY1234_attlog.dat'),'AEXY1234');
 assert.equal(serialOf('attlog.dat'),'');assert.equal(serialOf('log.txt'),'');assert.equal(serialOf('1_attlog.dat'),'');
});
test('A machine file is read: padded IDs, tab or space separated, CRLF, in order of the file',()=>{
 const r=parseAttlog('AEXY210960047_attlog.dat',sample,NOW);
 assert.equal(r.error,undefined);assert.equal(r.serial,'AEXY210960047');assert.equal(r.lines,4);assert.equal(r.rows.length,4);assert.equal(r.users,3);
 assert.deepEqual(r.rows[0],['9419','2026-10-01 02:17:37']);assert.deepEqual(r.rows[3],['12088','2026-10-31 10:15:11']);assert.equal(r.from,'2026-10-01 02:17:37');assert.equal(r.to,'2026-10-31 10:15:11');
 const spaced=parseAttlog('x_attlog.dat','101 2026-10-02 08:00:00 1 0 1 0\n102  2026-10-02 08:00:05',NOW);assert.equal(spaced.rows.length,2);
 const bom=parseAttlog('x_attlog.dat','\uFEFF'+sample,NOW);assert.equal(bom.rows.length,4);
});
test('The same punch twice in a file counts once',()=>{
 const r=parseAttlog('x_attlog.dat',sample+sample,NOW);assert.equal(r.rows.length,4);assert.equal(r.lines,8);
});
test('Other files are refused: the machine log, text, a spreadsheet, an empty file',()=>{
 const log='2026-02-28 9:28:15 /mnt/removable/md5 not found\r\n2026-02-28 9:29:04 /mnt/removable/md5 not found\r\n';
 assert.ok(parseAttlog('log.txt',log,NOW).error);assert.equal(parseAttlog('log.txt',log,NOW).rows.length,0);
 assert.ok(parseAttlog('a.dat','Name,Date,In,Out\nA,2026-10-01,09:00,18:00\n',NOW).error);assert.ok(parseAttlog('a.dat','',NOW).error);assert.ok(parseAttlog('a.dat','\r\n\r\n',NOW).error);
 const mostly=parseAttlog('a.dat',['1\t2026-10-01 08:00:00','junk','junk','junk'].join('\n'),NOW);assert.ok(mostly.error);   // most lines are not punches
 const few=parseAttlog('a.dat',['1\t2026-10-01 08:00:00','2\t2026-10-01 08:01:00','3\t2026-10-01 08:02:00','4\t2026-10-01 08:03:00','5\t2026-10-01 08:04:00','junk'].join('\n'),NOW);assert.equal(few.error,undefined);assert.equal(few.skipped.notPunch,1);
});
test('Impossible dates (machine clock reset to 2000, 30 February, 25:00, the far future) are left out and counted, not guessed',()=>{
 const text=['1\t2000-02-01 01:04:18\t1\t0','2\t2026-02-30 09:00:00\t1\t0','3\t2026-10-01 25:00:00\t1\t0','4\t2030-01-01 09:00:00\t1\t0','5\t2026-10-01 09:00:00\t1\t0','6\t2026-11-01 09:00:00\t1\t0'].join('\n');
 const r=parseAttlog('x_attlog.dat',text,NOW);assert.equal(r.rows.length,2);assert.equal(r.skipped.badDate,4);assert.deepEqual(r.rows.map(x=>x[0]),['5','6']);   // tomorrow is allowed (machine clocks run a little fast)
});
test('A punch already stored (any machine) is not added again; the same person on another machine at another second is',()=>{
 const stored=['9419\u00002026-10-01 02:17:37','6139\u00002026-10-01 02:20:18'];
 const list=[['9419','2026-10-01 02:17:37'],['9419','2026-10-01 02:17:45'],['6139','2026-10-01 02:20:18'],['7000','2026-10-01 09:00:00'],['7000','2026-10-01 09:00:00']];
 assert.deepEqual(freshPunches(stored,list),[['9419','2026-10-01 02:17:45'],['7000','2026-10-01 09:00:00']]);
 assert.deepEqual(freshPunches([],[]),[]);assert.deepEqual(freshPunches(stored,[['9419','2026-10-01 02:17:37']]),[]);
});
test('Machine name: typed name, else the serial number, else the file name; never an empty or dangerous one',()=>{
 assert.equal(usbMachineName('  Gate 2 ','AEXY1','a'),'Gate 2');assert.equal(usbMachineName('','AEXY210960047','a'),'USB AEXY210960047');assert.equal(usbMachineName(undefined,'','attlog.dat'),'USB attlog');
 assert.equal(usbMachineName('__proto__','X','a'),'USB drive');assert.equal(usbMachineName('a\u0000b\nc','',''),'abc');assert.equal(usbMachineName('x'.repeat(100),'','').length,60);
});
// the real files of the machines, when they are on this computer (not part of the repository)
const dl=path.join(process.env.USERPROFILE||'','Downloads');
if(fs.existsSync(dl)){const files=fs.readdirSync(dl).filter(f=>/_attlog\.dat$/i.test(f));
 if(files.length)test(`The ${files.length} real machine files in Downloads are all read without a single refused line`,()=>{let total=0;for(const f of files){const r=parseAttlog(f,fs.readFileSync(path.join(dl,f),'latin1'));assert.equal(r.error,undefined,f);assert.equal(r.skipped.notPunch,0,f);assert.equal(r.skipped.badDate,0,f);assert.ok(r.serial,f);total+=r.rows.length;}console.log('   punches read:',total);});}
console.log(`${count} USB punch file tests passed.`);
