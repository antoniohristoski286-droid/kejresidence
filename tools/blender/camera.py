"""Каде стои камерата во секоја соба (план-координати на станот, метри), почетната насока, кадарот за „Фото“ (yaw, pitch, fov) и светлината."""
EYE = 1.6
DAY = {'fill': 2.4, 'kelvin': 5400, 'tint': 4}                       # соби со прозорец
LAMP = {'kelvin': 4250, 'tint': -2}                       # ходник: вештачка светлина
WET = {'kelvin': 4250, 'tint': 3}                         # бања: без прозорец
CAMERA = {
    'A-living': {'spot': (6.35, 3.35), 'start': (42, -8), 'exposure': 0.1, 'light': DAY},
    'A-bedroom': {'spot': (2.70, 2.00), 'start': (-62, -12), 'photo': (-62, -16, 88), 'exposure': -0.35, 'light': DAY},
    'A-bath': {'spot': (1.28, 4.85), 'start': (-60, -10), 'photo': (-62, -16, 96), 'exposure': 0.15, 'light': WET},
    'A-hall': {'spot': (3.05, 4.85), 'start': (65, -8), 'photo': (75, -14, 96), 'exposure': 0.2, 'light': LAMP},
    'B-living': {'spot': (9.75, 4.05), 'start': (-35, -8), 'photo': (-30, -12, 92), 'west': True, 'exposure': 0.25, 'light': DAY},
    'B-bedroom': {'spot': (2.42, 2.50), 'start': (-55, -12), 'photo': (-48, -16, 92), 'exposure': -0.4, 'light': DAY},
    'B-bedroom2': {'spot': (2.25, 4.60), 'start': (-90, -12), 'photo': (-90, -16, 92), 'sky': -90, 'exposure': -0.35, 'light': DAY},
    'B-bath': {'spot': (4.10, 1.28), 'start': (15, -12), 'photo': (10, -16, 96), 'exposure': 0.15, 'light': WET},
    'B-hall': {'spot': (4.25, 4.00), 'start': (50, -8), 'photo': (30, -10, 92), 'west': True, 'exposure': 0.2, 'light': LAMP},
    'C-living': {'spot': (3.30, 3.30), 'start': (-15, -8), 'photo': (-10, -12, 96), 'exposure': 0.2, 'light': DAY},
    'C-bath': {'spot': (6.75, 1.35), 'start': (-45, -10), 'photo': (-45, -16, 96), 'exposure': 0.15, 'light': WET},
    'C-hall': {'spot': (6.25, 3.70), 'start': (-75, -8), 'photo': (-70, -12, 92), 'exposure': 0.2, 'light': LAMP},
}
