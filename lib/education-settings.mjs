export const EDU_MODULES = [
  ['participants','Peserta','Profil, riwayat, dan data peserta.'],
  ['admissions','Pendaftaran','Penerimaan peserta baru.', ['participants','programs','billing']],
  ['programs','Program & Paket','Program, kurikulum dasar, dan paket belajar.'],
  ['classes','Kelas & Kelompok','Pengelompokan peserta dan kapasitas.', ['participants','programs']],
  ['schedule','Jadwal & Sesi','Kalender pembelajaran dan sesi pengganti.', ['classes']],
  ['instructors','Pengajar','Data pengajar, kompetensi, dan honor.'],
  ['attendance','Absensi','Kehadiran peserta dan pengajar.', ['schedule']],
  ['materials','Materi','Kurikulum, bab, dan bahan belajar.', ['programs']],
  ['evaluation','Evaluasi & Progres','Catatan perkembangan, indikator, dan penilaian.', ['participants','programs']],
  ['certificates','Sertifikat & Kelulusan','Kriteria kelulusan dan sertifikat.', ['evaluation']],
  ['billing','Tagihan & Pembayaran','Pembayaran dan tagihan peserta.', ['participants']],
  ['participant_portal','Portal Peserta','Akses pribadi peserta dan wali.', ['participants']],
  ['communication','Komunikasi','Pesan dan pengumuman.'],
  ['inventory','Inventaris & Peralatan','Belum tersedia untuk pendidikan.'],
  ['assignments','Tugas & Ujian','Fitur pengumpulan dan penilaian yang sudah ada.', ['materials']],
  ['public_portal','Portal Publik','Katalog dan pendaftaran online.', ['programs']],
].map(([key,label,description,dependsOn=[]])=>({key,label,description,dependsOn,available:key!=='inventory'}));

export const EDU_DEFAULTS = {
  preset:'kustom', methods:['Luring','Daring','Hybrid'], participant_label:'Peserta', instructor_label:'Pengajar',
  learning_unit:'Sesi', academic_period:'', class_mode:'Kelompok', schedule_mode:'Tetap',
  modules:Object.fromEntries(EDU_MODULES.map(m=>[m.key,m.available])),
  payment_methods:['Tunai','Transfer bank','QRIS','E-wallet'],
  session_minutes:60, session_quota:0, replacement_sessions:true,
  assessment_mode:'Kombinasi', weighting:{attendance:0,assignments:0,exams:0,practice:0},
  grading_scale:'0–100', rubric_enabled:true, instructor_pay:'Per Sesi',
  extra_fields:[], require_guardian:true, portal:{registration:true,guardian:true,materials:true,grades:true,certificates:true}, notifications:true,
};

export const EDU_PRESETS = [
  ['bimbel','Bimbel','Kelas kelompok dan pendampingan akademik.',{participant_label:'Siswa',instructor_label:'Tutor',methods:['Luring','Daring','Hybrid']}],
  ['privat','Les Privat','Pertemuan perorangan dan jadwal fleksibel.',{instructor_label:'Tutor',class_mode:'Privat 1:1',schedule_mode:'Fleksibel'}],
  ['renang','Pelatihan Renang','Latihan praktik tatap muka.',{instructor_label:'Pelatih',session_minutes:45}],
  ['bahasa','Kursus Bahasa','Kelompok belajar dan latihan bahasa.',{learning_unit:'Pertemuan',methods:['Luring','Daring','Hybrid']}],
  ['musik','Kursus Musik','Sesi praktik bersama instruktur.',{instructor_label:'Instruktur',class_mode:'Privat 1:1',session_minutes:45}],
  ['olahraga','Akademi Olahraga','Latihan kelompok dan tim.',{instructor_label:'Pelatih',class_mode:'Tim olahraga',session_minutes:90}],
  ['kerja','Pelatihan Kerja','Kelas per batch dengan praktik intensif.',{instructor_label:'Instruktur',class_mode:'Batch',schedule_mode:'Intensif',session_minutes:90}],
  ['online','Kursus Online','Kelas daring dan materi per modul.',{learning_unit:'Modul',class_mode:'Kelas online',methods:['Daring'],schedule_mode:'Fleksibel'}],
  ['kustom','Kustom','Pertahankan pengaturan saat ini.',{}],
].map(([key,label,description,defaults])=>({key,label,description,defaults}));

export function mergeEducationSettings(settings) {
  const src=settings&&typeof settings==='object'&&!Array.isArray(settings)?settings:{};
  return {...EDU_DEFAULTS,...src, modules:{...EDU_DEFAULTS.modules,...src.modules,inventory:false},
    weighting:{...EDU_DEFAULTS.weighting,...src.weighting}, portal:{...EDU_DEFAULTS.portal,...src.portal},
    extra_fields:Array.isArray(src.extra_fields)?src.extra_fields:[]};
}

export function applyEducationPreset(settings,presetKey) {
  const preset=EDU_PRESETS.find(p=>p.key===presetKey);
  if(!preset) return mergeEducationSettings(settings);
  const src=mergeEducationSettings(settings);
  return presetKey==='kustom'?{...src,preset:presetKey}:{
    ...src,preset:presetKey, participant_label:'Peserta',instructor_label:'Pengajar',learning_unit:'Sesi',
    class_mode:'Kelompok',schedule_mode:'Tetap',methods:['Luring'],session_minutes:60,...preset.defaults
  };
}

const PATH_FEATURES = [
  ['/pendaftaran','admissions'],['/program-paket','programs'],['/pengajar','instructors'],['/chat','communication'],
  ['/halaman','public_portal'],['/catatan/siswa','participants'],['/catatan/peserta','participants'],
  ['/catatan/program','programs'],['/catatan/kelas','classes'],['/catatan/sesi','schedule'],
  ['/catatan/absensi','attendance'],['/catatan/materi_tugas','materials'],['/catatan/tugas','assignments'],
  ['/catatan/ujian','assignments'],['/catatan/evaluasi','evaluation'],['/catatan/sertifikat','certificates'],
  ['/catatan/tagihan','billing'],
];

export function educationFeatureForPath(path) {
  const pathname=(path||'').split(/[?#]/,1)[0];
  return PATH_FEATURES.find(([p])=>pathname===p||pathname.startsWith(p+'/'))?.[1]??null;
}

export function educationFeatureEnabled(settings,key) {
  return key==='inventory'?false:settings?.modules?.[key]!==false;
}
