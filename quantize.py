import onnx
from onnxruntime.quantization import quantize_dynamic, QuantType
import os

def shrink_hf_model():
    # Source the clean model from hf_model folder
    input_model = "hf_model/model.onnx"
    # Output to a NEW name to avoid Chrome's file lock
    output_model = "extension/ai_detector_quant.onnx"
    
    print(f"📦 IRIS-QUANT: Creating tiny quantized model...")
    
    quantize_dynamic(
        input_model,
        output_model,
        weight_type=QuantType.QUInt8,
        extra_options={'DisableShapeInference': False}
    )
    
    size_mb = os.path.getsize(output_model) / (1024*1024)
    print(f"✅ IRIS-QUANT: Done! Tiny model created at {output_model}")
    print(f"   Final Size: {size_mb:.2f} MB")

if __name__ == "__main__":
    shrink_hf_model()
