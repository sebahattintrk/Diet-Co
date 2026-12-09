#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

@interface RCT_EXTERN_MODULE(WatchBridge, RCTEventEmitter)
RCT_EXTERN_METHOD(syncUserToWatch:(nonnull NSNumber *)userId token:(NSString *)token apiBaseUrl:(NSString *)apiBaseUrl language:(NSString *)language waterTargetMl:(nonnull NSNumber *)waterTargetMl)
RCT_EXTERN_METHOD(syncLanguageToWatch:(NSString *)language)
RCT_EXTERN_METHOD(notifyWatchRefresh)
@end
