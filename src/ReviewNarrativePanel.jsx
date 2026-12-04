import {useState} from 'react';
import {ChevronDown, ChevronRight, CheckSquare, FileText} from 'lucide-react';

const groups = [
 {id:'kebutuhan',title:'Kebutuhan dan dokumen persiapan',items:[
 ['Dokumen kebutuhan menjadi dasar pemeriksaan','Dokumen kebutuhan yang tersedia digunakan sebagai dasar untuk menelaah kesesuaian barang/jasa dengan kebutuhan OPD. Pastikan dokumen yang menjadi rujukan merupakan dokumen yang berlaku dan telah dikonfirmasi oleh pihak terkait.'],
 ['Kesesuaian kebutuhan dengan DPA/RKA','Kebutuhan barang/jasa ditelaah terhadap dokumen perencanaan dan penganggaran yang tersedia. Kesesuaian akhir perlu dipastikan oleh pejabat yang berwenang berdasarkan dokumen anggaran yang sah.'],
 ['Uraian kebutuhan perlu diperjelas','Uraian kebutuhan masih memerlukan penjelasan lebih lanjut agar jenis, fungsi, jumlah, dan tujuan penggunaan barang/jasa dapat dipahami secara konsisten.'],
 ['Kuantitas berdasarkan kebutuhan','Kuantitas yang direncanakan perlu dicocokkan dengan kebutuhan riil, jumlah pengguna, kondisi persediaan, dan rencana pemanfaatan agar tidak terjadi kelebihan atau kekurangan pengadaan.'],
 ['Dokumen pendukung telah ditelaah','Dokumen pendukung yang tersedia telah ditelaah sebatas dokumen yang diterima. Keaslian, keberlakuan, dan kecukupan setiap dokumen tetap perlu dipastikan berdasarkan sumbernya.'],
 ['Dokumen pendukung belum lengkap','Terdapat dokumen pendukung yang belum tersedia atau belum memuat informasi yang diperlukan. Dokumen yang kurang perlu disebutkan secara spesifik dan dilengkapi sebelum proses dilanjutkan.'],
 ['Konsistensi antar dokumen','Informasi pokok pada dokumen kebutuhan, spesifikasi, rincian barang/jasa, dan dokumen anggaran perlu konsisten. Perbedaan data harus diklarifikasi dan diperbaiki pada dokumen sumber.'],
 ['Tujuan penggunaan perlu dikonfirmasi','Tujuan dan lokasi pemanfaatan barang/jasa perlu dikonfirmasi kepada OPD pemohon agar pemilihan spesifikasi, kuantitas, dan waktu pemenuhan sesuai kebutuhan.'],
 ['Kebutuhan bersifat mendesak','Apabila kebutuhan dinyatakan mendesak, alasan dan jadwal kebutuhannya perlu didukung penjelasan serta dokumen yang dapat diverifikasi. Label mendesak tidak dengan sendirinya mengubah ketentuan metode pengadaan.'],
 ['Hasil telaah dokumen perlu ditindaklanjuti','Hasil telaah menunjukkan beberapa informasi perlu dikonfirmasi kepada OPD/PPK. Tindak lanjut dan dokumen hasil klarifikasi perlu disimpan sebagai bagian dari rekam proses.']
 ]},
 {id:'spesifikasi',title:'Spesifikasi teknis dan kesesuaian produk',items:[
 ['Spesifikasi menggambarkan kebutuhan','Spesifikasi teknis perlu menggambarkan fungsi, karakteristik, mutu, ukuran, kapasitas, dan kinerja yang benar-benar dibutuhkan tanpa membatasi persaingan secara tidak beralasan.'],
 ['Spesifikasi belum cukup terukur','Sebagian spesifikasi masih bersifat umum atau belum terukur. Perlu ditambahkan parameter yang objektif agar kesesuaian produk dapat diperiksa secara konsisten.'],
 ['Merek atau model perlu dasar','Apabila dokumen menyebut merek/model tertentu, dasar penggunaan dan kesesuaiannya perlu ditelaah berdasarkan ketentuan yang berlaku serta kebutuhan yang dapat dipertanggungjawabkan.'],
 ['Kesesuaian produk berdasarkan bukti','Penilaian kesesuaian produk dilakukan berdasarkan informasi katalog, dokumen teknis, foto, atau bukti lain yang benar-benar diperiksa. Informasi yang belum tersedia tidak boleh dianggap telah terpenuhi.'],
 ['Perbedaan spesifikasi perlu dijelaskan','Ditemukan perbedaan antara spesifikasi kebutuhan dan informasi produk. Perbedaan tersebut perlu dirinci, dinilai dampaknya terhadap fungsi, dan diklarifikasi sebelum kesimpulan dibuat.'],
 ['Satuan dan volume perlu konsisten','Satuan, volume, ukuran kemasan, dan jumlah produk perlu diperiksa agar perbandingan harga dan pemesanan menggunakan dasar yang setara.'],
 ['Produk substitusi perlu verifikasi','Apabila digunakan produk substitusi, kesetaraan fungsi, mutu, kapasitas, kompatibilitas, dan manfaatnya perlu diverifikasi serta disetujui sesuai kewenangan.'],
 ['Kualitas dan garansi perlu diperiksa','Informasi kualitas, garansi, layanan purna jual, dan dukungan teknis perlu diperiksa apabila relevan dengan karakteristik barang/jasa yang dibutuhkan.'],
 ['Kesesuaian belum dapat dipastikan','Bukti yang tersedia belum cukup untuk memastikan kesesuaian spesifikasi. Diperlukan dokumen teknis, klarifikasi, atau pemeriksaan tambahan sebelum hasil ditetapkan.'],
 ['Spesifikasi perlu dikonfirmasi pemohon','Spesifikasi yang menjadi dasar pengadaan perlu dikonfirmasi kepada OPD/PPK agar tidak terjadi perbedaan penafsiran pada saat pemesanan dan penerimaan.']
 ]},
 {id:'harga',title:'Harga dan referensi pembanding',items:[
 ['Referensi harga sebanding','Referensi harga ditelaah dengan memperhatikan kesamaan spesifikasi, merek/model bila relevan, satuan, volume, lokasi, waktu pengamatan, dan komponen biaya agar pembanding benar-benar sebanding.'],
 ['Referensi harga perlu diperbarui','Referensi yang tersedia perlu diperbarui atau dikonfirmasi kembali karena waktu pengamatan, ketersediaan, atau kondisi penawaran dapat berubah.'],
 ['Harga belum dapat disimpulkan','Kewajaran harga belum dapat disimpulkan karena jumlah atau kualitas referensi pembanding belum memadai. Diperlukan penelusuran tambahan dan dokumentasi sumber harga.'],
 ['Komponen pengiriman perlu dihitung','Biaya pengiriman, pajak, instalasi, atau biaya lain yang relevan perlu diperjelas agar perbandingan menggunakan total biaya yang setara.'],
 ['Perbedaan harga perlu dianalisis','Perbedaan harga antar referensi perlu dianalisis dengan mempertimbangkan spesifikasi, kualitas, lokasi, layanan, volume, dan waktu penawaran; selisih saja tidak cukup untuk menyimpulkan kewajaran.'],
 ['Harga katalog perlu diverifikasi','Harga yang tercantum pada katalog perlu diperiksa kembali pada halaman produk dan saat transaksi, termasuk satuan, varian, ongkir, pajak, serta syarat penawaran.'],
 ['Harga pembanding tidak sebanding','Referensi tertentu tidak digunakan sebagai pembanding karena spesifikasi, satuan, kondisi, atau komponen biayanya tidak setara. Alasan pengecualian perlu dicatat.'],
 ['Harga dan HPS perlu konsisten','Nilai hasil perhitungan dan HPS perlu dicocokkan dengan sumber data, volume, satuan, serta komponen biaya yang digunakan. Perbedaan harus ditelusuri sebelum dokumen ditetapkan.'],
 ['Negosiasi perlu didokumentasikan','Apabila dilakukan negosiasi, hasil, pihak yang terlibat, waktu, dan bukti komunikasi/transaksi perlu didokumentasikan sesuai mekanisme yang berlaku.'],
 ['Kesimpulan harga bersifat berdasarkan bukti','Kesimpulan mengenai harga hanya dapat dibuat berdasarkan data pembanding yang relevan dan bukti yang diperiksa. Sistem tidak menetapkan kewajaran harga secara otomatis.']
 ]},
 {id:'penyedia',title:'Penyedia, UMKM, PDN, dan produk lokal',items:[
 ['Identitas penyedia perlu diverifikasi','Identitas dan informasi usaha penyedia perlu diperiksa melalui sumber resmi atau bukti yang relevan. Data yang belum diverifikasi harus dinyatakan demikian.'],
 ['Status UMK perlu bukti','Status usaha mikro/kecil perlu didukung data atau dokumen yang dapat diverifikasi. Klasifikasi tidak boleh disimpulkan hanya dari nama atau tampilan usaha.'],
 ['Prioritas produk dalam negeri','Aspek penggunaan Produk Dalam Negeri perlu diperhatikan sesuai ketentuan dan ketersediaan produk yang memenuhi kebutuhan. Dasar penilaian harus merujuk pada informasi dan bukti yang diperiksa.'],
 ['Nilai TKDN perlu dokumen','Nilai TKDN hanya dicantumkan apabila didukung informasi atau sertifikat yang dapat diverifikasi. Isian pada katalog perlu dicocokkan dengan dokumen sumber.'],
 ['Produk lokal perlu dibuktikan','Klaim produk lokal perlu didukung informasi asal produk atau bukti relevan. Lokasi penyedia tidak otomatis membuktikan bahwa produk merupakan produk lokal.'],
 ['Kategori usaha perlu sesuai','Bidang usaha dan ruang lingkup kegiatan penyedia perlu ditelaah kesesuaiannya dengan barang/jasa yang ditawarkan berdasarkan data perizinan yang tersedia.'],
 ['Daftar hitam perlu diperiksa','Pemeriksaan daftar hitam dilakukan melalui sumber resmi yang relevan pada waktu pemeriksaan. Hasil dan tanggal penelusuran perlu didokumentasikan.'],
 ['Informasi kinerja penyedia','Informasi kinerja, kemampuan, dan rekam pemenuhan penyedia dapat menjadi bahan pemeriksaan apabila tersedia bukti yang relevan dan dapat dipertanggungjawabkan.'],
 ['Penyedia perlu klarifikasi','Terdapat informasi penyedia yang belum jelas atau belum didukung bukti memadai. Klarifikasi perlu dilakukan dan hasilnya disimpan dalam dokumen proses.'],
 ['Pemeriksaan tidak menggantikan verifikasi resmi','Hasil pemeriksaan awal ini tidak menggantikan verifikasi dokumen, legalitas, status usaha, sertifikat, atau data resmi oleh pejabat yang berwenang.']
 ]},
 {id:'ketersediaan',title:'Ketersediaan barang dan pengiriman',items:[
 ['Ketersediaan stok perlu konfirmasi','Ketersediaan barang perlu dikonfirmasi langsung kepada penyedia pada saat proses pemesanan. Tampilan katalog tidak dengan sendirinya menjamin stok tersedia.'],
 ['Waktu pemenuhan perlu dipastikan','Estimasi waktu pemenuhan perlu dicocokkan dengan jadwal kebutuhan OPD dan dikonfirmasi secara tertulis kepada penyedia.'],
 ['Lokasi pengiriman perlu jelas','Alamat, titik serah, akses lokasi, dan pihak penerima perlu dipastikan agar biaya serta jadwal pengiriman dapat dihitung secara tepat.'],
 ['Biaya pengiriman perlu dirinci','Biaya pengiriman perlu dijelaskan apakah telah termasuk harga atau dibebankan terpisah, termasuk dasar perhitungan dan cakupan layanannya.'],
 ['Pengiriman bertahap perlu diatur','Apabila pengiriman dilakukan bertahap, jumlah, jadwal, lokasi, dan bukti serah terima setiap tahap perlu dicantumkan dengan jelas.'],
 ['Risiko keterlambatan perlu diantisipasi','Risiko keterlambatan dan ketergantungan pasokan perlu diperhatikan. Jadwal pemenuhan dan mekanisme komunikasi perlu disepakati sebelum pesanan dilaksanakan.'],
 ['Garansi dan layanan purna jual','Ketentuan garansi, penanganan kerusakan, penggantian, dan layanan purna jual perlu diperiksa apabila relevan dengan barang yang dipesan.'],
 ['Kapasitas penyedia perlu dikonfirmasi','Kemampuan penyedia memenuhi jumlah dan jadwal pesanan perlu dikonfirmasi berdasarkan stok, kapasitas, dan bukti komunikasi yang tersedia.'],
 ['Kesesuaian jadwal belum pasti','Jadwal pengiriman belum dapat dipastikan karena informasi penyedia belum lengkap. Diperlukan konfirmasi tertulis sebelum penetapan jadwal.'],
 ['Penerimaan barang perlu disiapkan','Pihak penerima, lokasi, jadwal pemeriksaan, dan kriteria penerimaan perlu disiapkan agar kesesuaian barang dapat diperiksa pada saat serah terima.']
 ]},
 {id:'administrasi',title:'Administrasi dan informasi produk',items:[
 ['Informasi katalog perlu lengkap','Informasi produk pada katalog perlu diperiksa meliputi nama, spesifikasi, satuan, varian, harga, foto, dan informasi penting lain yang relevan.'],
 ['Tautan produk perlu disimpan','Tautan halaman produk dan bukti penelusuran perlu disimpan agar sumber informasi yang digunakan dapat ditelusuri kembali.'],
 ['Kategori INAPROC perlu relevan','Kategori yang dipilih perlu dibandingkan dengan jenis, fungsi, dan karakteristik produk. Hasil pemeriksaan didukung bukti penelusuran kategori.'],
 ['Kategori penyedia perlu diklarifikasi','Kategori katalog yang dipilih penyedia belum dapat dipastikan relevansinya. Diperlukan penelusuran dan klarifikasi dengan menyimpan bukti yang diperiksa.'],
 ['Satuan katalog perlu diperiksa','Satuan pada katalog perlu dicocokkan dengan satuan kebutuhan dan perhitungan volume. Perbedaan isi kemasan harus diperhitungkan.'],
 ['Foto produk perlu cocok','Foto produk perlu dicocokkan dengan nama, varian, model, dan spesifikasi yang ditawarkan. Foto ilustrasi tidak cukup untuk memastikan seluruh spesifikasi.'],
 ['Dokumen transaksi perlu disimpan','Dokumen penawaran, hasil negosiasi, pesanan, dan bukti transaksi perlu disimpan sesuai tahapan yang benar-benar dilaksanakan.'],
 ['Data administrasi perlu konsisten','Nama penyedia, alamat, identitas usaha, nomor produk, satuan, dan nilai transaksi perlu konsisten pada dokumen terkait.'],
 ['Informasi belum tersedia','Informasi produk atau administrasi yang diperlukan belum tersedia secara memadai. Kekurangan perlu disebutkan secara spesifik untuk ditindaklanjuti.'],
 ['Koreksi data sebelum pemesanan','Data yang tidak konsisten atau keliru perlu dikoreksi pada sumbernya sebelum pesanan dibuat agar tidak menimbulkan perbedaan pada dokumen dan transaksi.']
 ]},
 {id:'rekomendasi',title:'Rekomendasi dan tindak lanjut',items:[
 ['Dapat dilanjutkan setelah verifikasi','Proses dapat dipertimbangkan untuk dilanjutkan setelah seluruh catatan yang relevan diverifikasi, dokumen dilengkapi, dan persyaratan pengadaan dipastikan terpenuhi.'],
 ['Perlu klarifikasi kepada OPD','Disarankan meminta klarifikasi kepada OPD/PPK mengenai kebutuhan, spesifikasi, kuantitas, atau jadwal yang belum jelas sebelum proses dilanjutkan.'],
 ['Perlu klarifikasi kepada penyedia','Disarankan meminta konfirmasi kepada penyedia mengenai spesifikasi, harga, stok, ongkir, jadwal, garansi, atau informasi lain yang belum didukung bukti.'],
 ['Perlu pembanding tambahan','Disarankan menambah referensi pembanding yang relevan dan sebanding sebelum menarik kesimpulan mengenai harga.'],
 ['Perlu perbaikan spesifikasi','Disarankan memperjelas atau memperbaiki spesifikasi agar terukur, sesuai kebutuhan, dan tidak membatasi persaingan secara tidak beralasan.'],
 ['Perlu melengkapi dokumen','Disarankan melengkapi dokumen dan bukti yang disebutkan dalam catatan pemeriksaan sebelum proses dilanjutkan.'],
 ['Perlu verifikasi PDN/UMK','Disarankan memverifikasi informasi PDN, TKDN, status UMK, dan/atau produk lokal melalui bukti yang relevan sebelum digunakan sebagai dasar pertimbangan.'],
 ['Perlu konfirmasi ketersediaan','Disarankan memperoleh konfirmasi ketersediaan dan jadwal pemenuhan dari penyedia sebelum membuat pesanan.'],
 ['Catatan perlu diselesaikan terlebih dahulu','Catatan pemeriksaan yang berpengaruh terhadap kebutuhan, spesifikasi, harga, atau kemampuan pemenuhan perlu diselesaikan dan didokumentasikan terlebih dahulu.'],
 ['Keputusan tetap pada pejabat berwenang','Rekomendasi ini merupakan bahan pertimbangan berdasarkan dokumen yang diperiksa dan tidak menggantikan keputusan pejabat berwenang sesuai tugas dan ketentuan.']
 ]},
 {id:'kesimpulan',title:'Kesimpulan hasil reviu',items:[
 ['Sesuai berdasarkan bukti yang diperiksa','Berdasarkan dokumen dan bukti yang diperiksa, aspek yang ditelaah dinilai sesuai pada ruang lingkup pemeriksaan ini. Kesimpulan tidak mencakup hal yang belum diperiksa atau belum didukung bukti.'],
 ['Sesuai dengan catatan tindak lanjut','Secara umum aspek yang ditelaah dapat dipertimbangkan sesuai, dengan catatan tindak lanjut yang harus diselesaikan dan didokumentasikan sebelum tahapan terkait dilaksanakan.'],
 ['Belum dapat disimpulkan','Hasil reviu belum dapat disimpulkan karena informasi atau bukti yang tersedia belum memadai. Diperlukan klarifikasi atau dokumen tambahan.'],
 ['Terdapat aspek yang belum sesuai','Ditemukan aspek yang belum sesuai dengan kebutuhan atau dokumen persiapan. Bagian yang tidak sesuai perlu diperbaiki dan diperiksa kembali.'],
 ['Perlu pemeriksaan ulang','Diperlukan pemeriksaan ulang setelah dokumen, spesifikasi, referensi harga, atau informasi penyedia diperbarui.'],
 ['Kesimpulan terbatas pada dokumen','Kesimpulan disusun berdasarkan dokumen dan bukti yang tersedia pada saat reviu, serta tidak menyatakan verifikasi atas hal yang tidak diperiksa secara langsung.'],
 ['Bukti pendukung menjadi dasar','Setiap kesimpulan harus dapat ditelusuri pada bukti pendukung yang relevan. Bukti yang tidak tersedia harus dinyatakan sebagai keterbatasan pemeriksaan.'],
 ['Tindak lanjut dicatat','Catatan dan tindak lanjut hasil reviu perlu dicatat agar penyelesaian setiap temuan dapat ditelusuri sebelum proses dilanjutkan.'],
 ['Tidak menetapkan penyedia otomatis','Hasil reviu ini bukan penetapan pemenang atau keputusan otomatis memilih penyedia. Penetapan dilakukan oleh pejabat sesuai kewenangan dan ketentuan.'],
 ['Berita acara mencerminkan kondisi aktual','Berita acara harus mencerminkan hasil pemeriksaan yang benar-benar dilakukan. Narasi yang dipilih perlu disesuaikan dengan kondisi paket dan bukti aktual.']
 ]}
];

export default function ReviewNarrativePanel({value=[],onChange}){
 const [opened,setOpened]=useState('kebutuhan');
 const selected=Array.isArray(value)?value:[];
 const toggle=(group,item)=>{
  const exists=selected.some(x=>x.id===group.id+'-'+item[0]);
  onChange(exists?selected.filter(x=>x.id!==group.id+'-'+item[0]):[...selected,{id:group.id+'-'+item[0],category:group.title,title:item[0],text:item[1]}]);
 };
 const edit=(id,text)=>onChange(selected.map(x=>x.id===id?{...x,text}:x));
 return <section className="review-narrative-panel">
  <div className="review-narrative-head"><div className="review-narrative-icon"><FileText size={19}/></div><div><b>Checklist narasi hasil reviu</b><p>Pilih narasi yang benar-benar sesuai dengan hasil pemeriksaan. Narasi terpilih akan masuk ke hasil cetak dan masih dapat diedit.</p></div><span className="review-narrative-count">{selected.length} dipilih</span></div>
  <div className="review-narrative-groups">{groups.map(group=><section className={'review-narrative-group'+(opened===group.id?' is-open':'')} key={group.id}>
   <button type="button" className="review-narrative-toggle" aria-expanded={opened===group.id} onClick={()=>setOpened(opened===group.id?'':group.id)}>{opened===group.id?<ChevronDown size={18}/>:<ChevronRight size={18}/>}<span><b>{group.title}</b><small>{group.items.filter(item=>selected.some(x=>x.id===group.id+'-'+item[0])).length} dari {group.items.length} dipilih</small></span></button>
   {opened===group.id&&<div className="review-narrative-options">{group.items.map(item=>{const id=group.id+'-'+item[0],chosen=selected.some(x=>x.id===id),saved=selected.find(x=>x.id===id);return <article className={'review-narrative-option'+(chosen?' selected':'')} key={id}><label><input type="checkbox" checked={chosen} onChange={()=>toggle(group,item)}/><span><b>{item[0]}</b><small>{item[1]}</small></span></label>{chosen&&<textarea aria-label={'Edit narasi '+item[0]} value={saved.text} onChange={e=>edit(id,e.target.value)} rows={3}/>}</article>})}</div>}
  </section>)}</div>
  {selected.length>0&&<button type="button" className="review-narrative-clear" onClick={()=>onChange([])}>Hapus semua pilihan</button>}
 </section>;
}
