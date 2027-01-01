const store = require('./lib/store');

if (store.getNovels().length === 0) {
  const novel = store.createNovel({
    title: 'Khó Kìm Lòng Nổi',
    author: 'Thảo Tửu Đích Khiếu Hoa Tử',
    status: 'completed',
    genres: ['GL Bách Hợp', 'Niên hạ', 'Đô thị tình duyên', 'Tình hữu độc chung'],
    description: `[GL Bách Hợp] 《Khó Kìm Lòng Nổi》
Tác giả: Thảo Tửu Đích Khiếu Hoa Tử [Hoàn + Phiên ngoại]

Lần đầu Sở Vân gặp Hạ Tây Ninh, đối phương mới vừa trưởng thành, dáng người cao gầy, có phần thanh lãnh cô ngạo, gặp ai cũng chẳng buồn để ý, mang một vẻ lãnh đạm xa cách đầy chán đời.
Cư dân trong tòa nhà đều bảo người này không dễ chọc, nên tránh xa một chút.
Sở Vân không đi trêu chọc, nhưng cũng chẳng tránh xa.
Có lẽ chính từ khoảnh khắc ấy, Hạ Tây Ninh đã nảy sinh tâm tư khác với nàng, chôn giấu mơ ước không nên có, để rồi về sau không còn kìm nén nhẫn nhịn nữa, tình yêu điên cuồng sinh sôi, phá tan bức tường xiềng xích của lý trí.

Thục nữ x Tiểu chó săn niên hạ
【Không phải ngược văn】 Có thiết lập riêng, xin đừng khảo cứu.`,
  });

  const toHtml = (txt) =>
    txt
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => (p === '✦ ✦ ✦' ? `<p class="scene-break">✦ ✦ ✦</p>` : `<p>${p}</p>`))
      .join('\n');

  store.createChapter({
    novelId: novel.id,
    title: 'Chương 1: Hạ Tây Ninh',
    content: toHtml(`Mở đầu

Năm 2008, Sở Vân 32 tuổi. Nếu không có gì bất ngờ, nàng hẳn sẽ trở thành một người trong hàng triệu người bình thường, sống một cuộc đời bình đạm nhưng yên ổn, cả đời chỉ có thế. Vậy mà nàng lại cố tình gặp được Hạ Tây Ninh.

Hạ Tây Ninh 18 tuổi, mang độ tuổi rực rỡ như ánh xuân cùng cơ thể vừa chớm trưởng thành, tiền đồ lẽ ra phải rộng mở tươi sáng, thế nhưng lại sống trong vũng lầy.

Sở Vân chẳng qua chỉ tốt bụng đỡ cô một tay, vô tình bước chân vào đó. Nàng sinh lòng thèm muốn, biết rõ là không thể nhưng vẫn cố chấp ngược gió mà đi, trong bóng tối gắt gao nắm chặt tia sáng này, dù thế nào cũng không chịu buông tay, nhất quyết gieo nhân duyên của hai người xuống vũng lầy, điên cuồng tưới tắm cho đến khi kết thành trái ngọt viên mãn.

—— Tôi chìm trong đêm tối, gặp được em, trời quang bừng sáng.

✦ ✦ ✦

Chính văn

Đầu tháng Giêng, đúng ngày Tiểu Hàn, Sở Vân ngồi tàu hỏa xuôi nam trở về thành phố C.

Thời bấy giờ đường sắt cao tốc chưa thông tuyến, giao thông thành phố C không phát triển như sau này, ngay cả ga Bắc cũng mới đưa vào vận hành hai năm trước. Nàng đã rời đi mười mấy năm, khi một lần nữa đặt chân trở lại mảnh đất này, cảm thấy vừa xa lạ vừa quen thuộc, trong ga người đông như kiến, hành khách qua lại có phần chen chúc.

Trần Quân Hoa đang đợi trên quảng trường, đi cùng còn có con gái bà là Hạ Tây Ninh.`),
  });

  store.createChapter({
    novelId: novel.id,
    title: 'Chương 2: Tạp chí',
    content: toHtml(`Thời tiết thành phố C hay đổi thất thường, lúc nắng chói chang lúc mây đen che kín mặt trời. Sở Vân chưa từng để ý, hồi đó nàng vẫn chưa có khái niệm gì về những chuyện này. Gió thổi rối tung cả mái tóc, nàng vén mấy lọn tóc lòa xòa trước trán ra sau tai, thoắt cái đã lấy hết đồ đạc ra ngoài.

Chiếc khăn choàng rất dài, khẽ động đậy mấy cái cũng chẳng xê dịch, vẫn cứ phủ nguyên trên tay Hạ Tây Ninh như thế.

Hạ Tây Ninh lặng lẽ rụt tay lại mà không để lộ dấu vết.`),
  });

  store.createChapter({
    novelId: novel.id,
    title: 'Chương 3: Khăn choàng',
    content: toHtml(`Cơ thể tuổi mười tám đôi mươi thanh mảnh, đôi chân dài cân đối, vòng eo thon cùng đường sống lưng rõ nét, tấm lưng trơn láng như ngọc. Khi cúi người xuống, hai bên xương bướm khẽ nhô lên, cánh tay không chút mỡ thừa, gầy nhưng rắn chắc có lực.

Giống như thân trúc mới trồi khỏi mặt đất, vóc dáng cao ráo, tràn đầy sức sống trẻ trung.`),
  });

  console.log('Seeded novel:', novel.title);
} else {
  console.log('Novels already exist, skipping seed.');
}
