"""Small offline terminology bridge. Categories are bidirectional and contain no answers."""
from __future__ import annotations

import re

GROUPS = """
安装 部署 搭建 装好 配环境 setup install
发版 发布 上线 上生产 推到线上 投产 release
生产环境 线上环境 正式环境 production
回退 回滚 撤回版本 降级版本 rollback
故障 出事 宕机 崩溃 异常 outage crash
限流 限速 rate-limit
重试 重发 retry
延迟 耗时 响应慢 卡顿 特别卡 加载慢 性能 latency
加速 提速 优化性能
去重 幂等 重复请求 收两遍 重复扣款 重复提交
支付 付款 扣款 收款 payment
数据库 数据库实例 db database
备份 数据副本 备份文件 备份副本 backup
缓存 cache
前端 网页项目 web端 frontend
后端 服务端 backend
包管理器 安装依赖 拉依赖 依赖管理 包管理
自动测试 集成用例 集成测试 回归 用例 自测
修复 排障 修好 解决问题 修补 fix
仓库 代码库 代码仓 库地址 repo repository
密钥 秘钥 接口凭证 访问令牌 api-key token
版本控制 分支管理 git
配置 参数设置 配置文件 config
快捷键 键盘组合 热键 hotkey
屏幕 显示器 显示屏 monitor
手机 移动电话 智能机 smartphone
计算机 电脑 笔记本电脑 pc
网络 无线网 wifi wi-fi
开会 会议 碰头 例会 meeting
周报 每周总结 一周总结 每星期的工作总结
文档 说明书 开发说明 docs
翻译 译文 译成 translate
术语 专业词汇 行业用语
打电话 电话联系 拨号 致电 通话
邮件 电子邮箱 信箱 email
联系 联络 找到我 通知我
紧急 急事 特别急 加急 尽快
免打扰 打扰 休息时间 勿扰 静音
发票 收据 凭证 票据
报销 报账 找财务
高铁 动车 火车 铁路 列车
飞机 航班 机票 飞行 航空
打车 出租车 网约车 叫车 的士
过道 走道 走廊
座位 选座 坐哪
公司 单位 上班 职场
通勤 上下班 交通工具
居住 安家 定居 住址 现居 搬到 住在 落脚
房租 租金 月租 住房费用
搬家 搬迁 乔迁 换住处
过敏 过敏原 忌口 过敏反应
坚果 果仁
植物奶 植物乳 燕麦奶 豆奶
咖啡 奶咖 拿铁 美式 咖啡因
甜度 含糖量 几分糖 多甜
熟睡 入睡 睡不着 失眠 睡眠
预防针 疫苗 防疫 接种
宠物 猫咪 小猫 猫猫 橘猫
宠物寄养 寄养 代养 帮忙照顾
生日 庆生 生辰 诞辰
妈妈 母亲 老妈 母亲大人
爸爸 父亲 老爸 父亲大人
礼物 贺礼 礼品 赠礼
考试 备考 应试 考级
工作总结 汇报 总结报告
锻炼 健身 运动 健体
编程 写代码 开发程序 coding
书房 看书的房间 看书那个房间
预算 价格上限 价位 最多能花
摄影 拍照 取景 照相
日落 黄昏 傍晚 夕阳
海边 沙滩 海滩
"""
# Only whole Latin words, to avoid matching e.g. "db" inside a longer identifier.
LOOKUP = {word: i for i, group in enumerate(GROUPS.splitlines()) for word in group.split()}
PATTERN = re.compile("|".join(sorted((r"\b" + re.escape(w) + r"\b" if w.isascii() else re.escape(w)
                                      for w in LOOKUP), key=len, reverse=True)))


def concepts(text):
    return {LOOKUP[m.group()] for m in PATTERN.finditer(text.casefold())}
