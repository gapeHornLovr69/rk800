# RK800 voice activation and gallery research

## Wake-word design

Wake-word detection, speech recognition, and command interpretation should be separate stages. A compact on-device detector can process short audio frames locally and open a capture window only after the user’s wake phrase is detected. The post-wake recognizer then produces a transcript; only that transcript (not a continuous microphone stream) is sent to the authenticated Groq Edge Function for structured command interpretation.

Porcupine is a candidate because its vendor documents an Android SDK, custom phrases, and fully on-device inference [1]. Its licensing terms must be checked before adoption, and vendor benchmarks should not be treated as handset CPU, battery, or accuracy measurements for RK800. openWakeWord is another candidate with an Apache-2.0 repository license and published pretrained models [2]. Its documented implementation is a Python package using ONNX/TFLite components, so native Android model/runtime integration and app packaging need a proof of concept before selection. Evaluate both against the same audio corpus and a real Android reference device.

Android’s microphone foreground-service type requires a manifest service type and corresponding permissions. The microphone permission is subject to while-in-use restrictions, so an app cannot assume it may create such a service from the background. Foreground services also require a visible notification [3] [4]. Therefore, persistent wake listening is permission-, lifecycle-, OS-, and device-dependent. The app must provide a visible listening state and stop/disable cleanly when Android denies or ends capture.

## Gallery access and capture-date search

Use MediaStore through `ContentResolver` for library queries only after the relevant user-granted access exists. Android’s guidance recommends the system Photo Picker when selecting specific items is sufficient; broad image/video permissions have restricted use cases [5]. Support partial/selected-photo access and denied permission as normal states, and do not request broad file-system access.

For a query such as “photos from December 2023,” filter on the image capture timestamp (`DATE_TAKEN`) when available. It is distinct from when an item was added/imported (`DATE_ADDED`) or modified (`DATE_MODIFIED`) [6]. If capture metadata is absent, clearly indicate that the result is unavailable or use a clearly labeled fallback only with the user’s understanding. Keep gallery URIs and metadata on-device; do not include them in analytics or assistant command logs.

## References

[1]: https://picovoice.ai/products/voice/wake-word/ "Picovoice Porcupine Wake Word"
[2]: https://github.com/dscripka/openWakeWord "openWakeWord source repository"
[3]: https://developer.android.com/develop/background-work/services/fgs/service-types#microphone "Android foreground service microphone type"
[4]: https://developer.android.com/develop/background-work/services/foreground-services "Android foreground services overview"
[5]: https://developer.android.com/training/data-storage/shared/media "Android shared media and MediaStore access"
[6]: https://developer.android.com/reference/android/provider/MediaStore.Images.ImageColumns "Android MediaStore image columns"
