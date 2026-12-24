// Tải đủ độ đậm và bộ chữ tiếng Việt của Be Vietnam Pro TRƯỚC khi vẽ chữ lên canvas.
// Google Fonts chia font thành nhiều gói, gói có dấu (Ạ Ế Ộ Đ Ư…) chỉ tải khi trang cần tới; canvas vẽ xong là thôi,
// nên thiếu bước này thì bảng tên, bảng hiệu bị lẫn chữ của font khác ở các chữ có dấu.
const CHU = 'AaÂâÊêÔôĂăĐđƠơƯưẠạẤấẾếỀềỂểỄễỆệỐốỒồỔổỘộỚớỢợỨứỰựỲỳỸỹỴỵ₫';
export const font = { ok: false };
const all = document.fonts?.load ? Promise.all([400, 500, 600, 700, 800, 900].map(w => document.fonts.load(`${w} 40px "Be Vietnam Pro"`, CHU))).then(L => { font.ok = L.every(f => f.length > 0); }, () => {}) : Promise.resolve();
export const fontLoaded = all;                                                      // khi nào có thật thì thôi, để vẽ lại chữ đã lỡ vẽ
export const fontReady = Promise.race([all, new Promise(r => setTimeout(r, 6000))]);   // mạng quá chậm thì vô quán trước, chữ vẽ lại sau
