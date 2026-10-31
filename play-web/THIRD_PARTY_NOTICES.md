# Third-party notices

The built page bundles the following packages (installed from npm, not vendored):

- **Arco Design React** (`@arco-design/web-react` 2.66.18), MIT License, Copyright (c) 2020-present Bytedance, Inc. and its affiliates. https://github.com/arco-design/arco-design
- **React / React DOM** 18.3.1, MIT License, Copyright (c) Meta Platforms, Inc. and affiliates.

The full MIT license texts ship in each package under `node_modules/<pkg>/LICENSE`. The Docker build also copies Arco's LICENSE into the image at `/usr/share/nginx/html/licenses/arco-design-LICENSE.txt`.
