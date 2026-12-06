export const formatBytes = value => value < 1024 ? `${value} B` : value < 1048576 ? `${(value / 1024).toFixed(0)} KB` : `${(value / 1048576).toFixed(1)} MB`;
