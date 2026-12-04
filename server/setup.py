import sys
from pathlib import Path

import pybind11
from pybind11.setup_helpers import Pybind11Extension
from setuptools import setup

ROOT = Path(__file__).resolve().parent.parent

# The Linux flags below (-Bstatic, --start-group, -ldrm) are not understood by the macOS
# linker, so on macOS the static libraries are linked by path, as in binding.gyp.
MACOS_LINK_ARGS = [
    *(
        str(ROOT / 'ffmpeglibs' / 'lib' / f'lib{name}.a')
        for name in (
            'avcodec',
            'avdevice',
            'avfilter',
            'avformat',
            'avutil',
            'swresample',
            'swscale',
        )
    ),
    str(ROOT / 'onnxlibs' / 'lib' / 'libonnxruntime.a'),
    '-lm',
    '-lstdc++',
]

LINUX_LINK_ARGS = [
    '-L../ffmpeglibs/lib',
    '-Wl,-Bstatic,--start-group',
    '-lavutil',
    '-lavcodec',
    '-lavdevice',
    '-lavfilter',
    '-lavformat',
    '-lswresample',
    '-lswscale',
    '-Wl,--end-group',
    '-L../onnxlibs/lib',
    '-Wl,-Bstatic',
    '-lonnxruntime',
    '-Wl,-Bdynamic',
    '-ldrm',
    '-lm',
    '-lc',
    '-lz',
    '-llzma',
    '-lbz2',
    '-lstdc++',
]

ext_modules = [
    Pybind11Extension(
        'video_reader',
        ['../video_reader/video_reader.cpp',
         '../video_reader/python_wrapper.cpp',
         ],
        include_dirs=[
            pybind11.get_include(),
            '../onnxlibs/include',
            '../ffmpeglibs/include',
            '../video_reader'
        ],
        library_dirs=[
            '../onnxlibs/lib'
            '../ffmpeglibs/lib'
        ],
        extra_compile_args=['-std=c++14', '-fPIC'],
        extra_link_args=(
            MACOS_LINK_ARGS if sys.platform == 'darwin' else LINUX_LINK_ARGS
        ),
        language='c++'
    ),
]

setup(
    name='video_reader',
    ext_modules=ext_modules,
    install_requires=['pybind11>=2.6.0'],
    setup_requires=['pybind11>=2.6.0'],
)
