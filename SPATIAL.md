# 场地标定、动线与照片效果

与 neon-1 的 item54-event 和 item55-quote-prepress 合并后，在 item54-event 下执行 `python3 -m uvicorn server.app:app --host 127.0.0.1 --port 3054`。需另有 numpy、opencv-python-headless 和 Pillow。离线出图，无外部服务调用。选择两套样例或上传自己的平面图和场地照，输入米制长宽、净高、人数、需求，生成后看点位图、效果图、物料和报价。下载目录 06_walk.svg 可直接打开看轴测图。

- `python3 tests/test_spatial.py` 同时验四项产出、价格桥接、图纸实际外框、四处墙柱、障碍移位、无通路拒绝、投影四角及显隐标识。分工作区用 `EVENT_BASE=./orders/item54-event python3 tests/test_spatial.py`。EVENT_OUT 指向留档目录，PHOTO_indoor_hall 和 PHOTO_outdoor_plaza 可传已授权照片路径。
- 图纸用浅底矩形净区、深色边线和实心柱。尺度来自用户给出的实寸，按几何轮廓去图签，比例偏差大于 8% 或复杂墙线拒绝自动处理。调用 refine_layout 可传 bounds=(左,上,右,下) 像素框和 blocked=[(左,上,右,下)] 米制障碍列表。检查 spatial_checks 中的识别和移位记录，核对图中细柱、文本和不规则障碍。
- 每件物料保留原规格。改动其占位后使用 20 cm 网格绕障，先按方案宽度计算，阻断时尝试 1.8 米并记录实际取值。场内参考线终点可能向内移动，不保证经过实际门洞。此处仅做平面占用检查，不能替代专业现场核验。
- 默认按 16:9 中心裁切照片，以直线估计地面远端、消失方向，用平面投影摆放主要物料。compose_view 的 quad 参数可人工指定归一化远左、远右、近右、近左角。不能从单照片精确还原相机高度、遮挡或承重。远端无明显墙线时回退到默认视角，详见 spatial_checks.photo。
- 立体示意以物料组为单位，部分成组小件合并。示例底图为程序绘制，实际照片与复杂图纸需另测。只交附“效果示意 · AI生成 · 非实景”及 PNG 文本标识的照片效果；轴测图含 SVG metadata 和可见标识。

