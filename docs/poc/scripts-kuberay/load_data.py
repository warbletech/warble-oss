"""
Load and preprocess UCI Adult Income dataset.
Same dataset as Kaggle's "Adult Income Dataset" (UCI mirror).
"""
import pandas as pd
import numpy as np
from pathlib import Path

COLUMNS = [
    "age", "workclass", "fnlwgt", "education", "education_num",
    "marital_status", "occupation", "relationship", "race", "sex",
    "capital_gain", "capital_loss", "hours_per_week", "native_country", "income"
]

DATA_DIR = Path(__file__).parent / "data"


def load_adult(split: str = "train") -> pd.DataFrame:
    fname = "adult.data" if split == "train" else "adult.test"
    skiprows = 0 if split == "train" else 1  # test file has a header line
    df = pd.read_csv(
        DATA_DIR / fname,
        names=COLUMNS,
        sep=", ",
        engine="python",
        skiprows=skiprows,
        na_values="?",
    )
    df["income"] = df["income"].str.rstrip(".").map({"<=50K": 0, ">50K": 1})
    df = df.dropna()
    cat_cols = df.select_dtypes(include="object").columns.tolist()
    df = pd.get_dummies(df, columns=cat_cols, drop_first=True)
    return df


def get_train_test():
    train = load_adult("train")
    test = load_adult("test")
    common = sorted(set(train.columns) & set(test.columns))
    train = train[common]
    test = test[common]
    return train, test


if __name__ == "__main__":
    train, test = get_train_test()
    print(f"Train: {train.shape}")
    print(f"Test:  {test.shape}")
    print(f"Positive rate (train): {train['income'].mean():.3f}")
    print(f"Columns ({len(train.columns)}): {list(train.columns)[:5]} ...")
