import CourseDemo from './CourseDemo';
export const metadata={
  title:'Demo Kursus Renang · PRASARA Bisnis',
  description:'Coba pengelolaan murid, pelatih, absensi, jadwal, paket dan kas dengan data simulasi tanpa login.',
  robots:{index:false,follow:false},
  openGraph:{title:'Demo Kursus Renang · PRASARA',description:'Coba aplikasi bisnis kursus renang tanpa login. Semua data adalah simulasi.',images:['/beranda-pendidikan.webp']},
};
export default function Page(){return <CourseDemo/>;}
