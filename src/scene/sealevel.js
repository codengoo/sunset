/* Mực nước biển dùng chung cho shader + CPU (tách riêng để không vòng import giữa water.js và tide.js).
 * SEA: mực nước đang hiển thị (m, đã làm mượt) — cập nhật mỗi khung bởi updateTide() trong tide.js.
 * WET_TOP: mức nước cao nhất ~3 giờ qua (trừ dần khi cát khô) — dưới mức này cát / đá còn ướt. */
export const SEA = { value: 0 };
export const WET_TOP = { value: 0 };
