import { qrMatrix } from '@/lib/qr';
import { logoUrl } from '@/lib/logo';
import { download } from '@/lib/zip';
import { tgl } from '@/lib/format';

export const certificateColors = {green:'#116048',gold:'#845915',navy:'#184569'};
export const verifyUrl = (token) => window.location.origin+'/verifikasi-sertifikat/'+token;

export async function downloadCertificate(document) {
  const {PDFDocument,StandardFonts,rgb}=await import('pdf-lib');
  const pdf=await PDFDocument.create();
  const page=pdf.addPage([842,595]);
  const serif=await pdf.embedFont(StandardFonts.TimesRomanBold);
  const signature=await pdf.embedFont(StandardFonts.TimesRomanItalic);
  const font=await pdf.embedFont(StandardFonts.Helvetica);
  const hex=certificateColors[document.theme]||certificateColors.green;
  const shade=rgb(...[1,3,5].map((i)=>parseInt(hex.slice(i,i+2),16)/255));
  const gold=rgb(.72,.52,.18);
  const clean=(value)=>Array.from(String(value||'').replace(/\s+/g,' '),(c)=>{
    try{font.encodeText(c);return c;}catch{return '?';}
  }).join('');
  const center=(value,y,size,face=font,max=645)=>{
    const text=clean(value);
    if(!text)return;
    const width=face.widthOfTextAtSize(text,size);
    const adjusted=Math.min(size,size*max/width);
    page.drawText(text,{x:(842-face.widthOfTextAtSize(text,adjusted))/2,y,size:adjusted,font:face,color:shade});
  };
  page.drawRectangle({x:0,y:0,width:842,height:595,color:rgb(.98,.975,.96)});
  page.drawRectangle({x:22,y:22,width:798,height:551,borderColor:shade,borderWidth:8});
  page.drawRectangle({x:34,y:34,width:774,height:527,borderColor:gold,borderWidth:1.5});
  const url=logoUrl(document.logo_path);
  if(url) {
    try {
      const response=await fetch(url);
      if(response.ok) {
        const image=await pdf.embedJpg(await response.arrayBuffer());
        const fit=image.scaleToFit(80,52);
        page.drawImage(image,{x:(842-fit.width)/2,y:499,width:fit.width,height:fit.height});
      }
    } catch { /* The business name remains visible if the logo is unavailable. */ }
  }
  center(document.business,477,16,serif);
  center('Sertifikat',418,49,serif);
  center(document.kind,390,19);
  center('Diberikan kepada',345,13);
  center(document.name,286,43,serif);
  center(document.program,240,23,serif);
  center(document.number,200,12);
  center(tgl(document.date),179,12);
  center(document.signer,119,22,signature);
  page.drawLine({start:{x:320,y:110},end:{x:522,y:110},color:gold,thickness:1});
  center(document.signer_role||'Penandatangan',89,11);
  const matrix=qrMatrix(verifyUrl(document.token));
  const cell=76/matrix.length;
  page.drawRectangle({x:631,y:66,width:90,height:90,color:rgb(1,1,1)});
  matrix.forEach((row,y)=>row.forEach((on,x)=>{
    if(on)page.drawRectangle({x:638+x*cell,y:73+(matrix.length-y-1)*cell,width:cell,height:cell,color:rgb(.06,.06,.06)});
  }));
  page.drawText('Pindai untuk verifikasi',{x:626,y:53,font,size:9,color:shade});
  pdf.setTitle('Sertifikat · '+document.number);
  download(new Blob([await pdf.save()],{type:'application/pdf'}),document.number+'.pdf');
}
