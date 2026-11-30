import TIMHandlerImp from "./sdk/tim-handler-imp";

let instance = null

// 惰性单例：首次真正需要 IM 时才创建实例（配合 TIM SDK 的惰性加载）
export function getIMHandlerFactory() {
    if (!instance) {
        instance = new TIMHandlerImp()
    }
    return instance
}
