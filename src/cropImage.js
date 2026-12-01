export function createCroppedImage(source, area, fileName = "receipt.jpg") {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const crop =
        area.unit === "%"
          ? {
              x: (image.naturalWidth * area.x) / 100,
              y: (image.naturalHeight * area.y) / 100,
              width: (image.naturalWidth * area.width) / 100,
              height: (image.naturalHeight * area.height) / 100,
            }
          : area;
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(crop.width);
      canvas.height = Math.round(crop.height);
      const context = canvas.getContext("2d");
      context.drawImage(
        image,
        Math.round(crop.x),
        Math.round(crop.y),
        Math.round(crop.width),
        Math.round(crop.height),
        0,
        0,
        canvas.width,
        canvas.height,
      );
      canvas.toBlob(
        (blob) => {
          if (!blob) return reject(new Error("Could not crop image"));
          resolve(
            new File([blob], fileName.replace(/\.[^.]+$/, ".jpg"), {
              type: "image/jpeg",
            }),
          );
        },
        "image/jpeg",
        0.92,
      );
    };
    image.onerror = () => reject(new Error("Could not load image"));
    image.src = source;
  });
}
